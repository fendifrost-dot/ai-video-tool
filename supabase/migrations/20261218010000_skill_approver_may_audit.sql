-- Designated approver may approve after auditing (Class C).
-- Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq. Do not use the Supabase CLI.
--
-- Keep author separation: the draft author still cannot audit or approve.
-- A designated approver (or Fendi in the app) may approve a version they audited,
-- as long as they are not the author, still with Fendi's words and time for agent calls.
-- Seeds Grok as a designated approver when that credential exists and is not revoked.

insert into public.skill_approvers (owner_user_id, credential_id)
select c.owner_user_id, c.id
  from public.batch_credentials c
 where c.id = '82a40690-4c5c-4c14-8b75-a17d688ac632'
   and c.revoked_at is null
on conflict do nothing;

create or replace function public.approve_skill_method(
  p_version_id uuid,
  p_fendi_words text,
  p_instructed_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  v public.production_skill_versions%rowtype;
  aud public.skill_method_audits%rowtype;
  existing public.skill_method_approvals%rowtype;
  v_actor text;
  v_label text;
  v_display text;
  v_id uuid;
  v_sha text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into v from public.production_skill_versions where id = p_version_id and user_id = v_uid;
  if v.id is null then
    raise exception 'skill version not found';
  end if;
  if v.status = 'published' then
    raise exception 'This version is already published.';
  end if;
  v_sha := coalesce(v.body_sha, public.avt_skill_body_sha(
    v.instructions, v.supported_tools, v.dependencies, v.examples, v.evidence, v.method_settings, v.free_settings
  ));
  select * into aud
  from public.skill_method_audits
  where skill_version_id = v.id and body_sha = v_sha
  order by created_at desc
  limit 1;
  if aud.id is null or aud.result <> 'pass' then
    raise exception 'Approval waits for a passing audit of this exact version.';
  end if;
  v_actor := coalesce(v_cred::text, v_uid::text);
  if v.author_id is not null and v_actor = v.author_id then
    raise exception 'The agent that logged this draft cannot approve it.';
  end if;
  select * into existing
  from public.skill_method_approvals
  where skill_version_id = v.id and audit_id = aud.id
  limit 1;
  if existing.id is not null then
    return jsonb_build_object('id', existing.id, 'already', true, 'display', existing.display, 'status', v.status);
  end if;
  if v_cred is not null then
    if not exists (
      select 1 from public.skill_approvers where owner_user_id = v_uid and credential_id = v_cred
    ) then
      raise exception 'This agent is not a designated approver. Fendi chooses approvers in the app.';
    end if;
    if coalesce(trim(p_fendi_words), '') = '' then
      raise exception 'An approver agent has to include Fendi''s exact words.';
    end if;
    if p_instructed_at is null then
      raise exception 'An approver agent has to include the time Fendi gave that instruction.';
    end if;
    select label into v_label from public.batch_credentials where id = v_cred;
    v_display := format('Approved by %s on Fendi''s instruction: "%s"', coalesce(v_label, 'approver'), trim(p_fendi_words));
  else
    v_label := 'Fendi';
    v_display := 'Approved by Fendi in the app.';
  end if;
  insert into public.skill_method_approvals (
    user_id, skill_version_id, audit_id, body_sha, approver_id, approver_label, fendi_words, instructed_at, display
  ) values (
    v_uid, v.id, aud.id, v_sha, v_actor, coalesce(v_label, 'approver'),
    nullif(trim(coalesce(p_fendi_words, '')), ''), p_instructed_at, v_display
  ) returning id into v_id;
  perform set_config('avt.skill_transition', '1', true);
  update public.production_skill_versions
     set status = 'approved'
   where id = v.id and user_id = v_uid;
  return jsonb_build_object('id', v_id, 'already', false, 'display', v_display, 'status', 'approved', 'approver_id', v_actor);
end $$;

create or replace function public.publish_skill_version(p_version_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v public.production_skill_versions%rowtype;
  aud public.skill_method_audits%rowtype;
  v_sha text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  select * into v from public.production_skill_versions
   where id = p_version_id and user_id = auth.uid();
  if not found then
    raise exception 'version not found';
  end if;
  if v.status = 'published' and v.is_current then
    return jsonb_build_object('id', v.id, 'already', true, 'is_current', true, 'published_before_audit', v.published_before_audit);
  end if;
  if not exists (
    select 1 from public.skill_validations s
    where s.skill_version_id = p_version_id
      and s.user_id = auth.uid()
      and s.result = 'pass'
      and s.effect_preset_id is null
  ) then
    raise exception 'publish requires a passing validation';
  end if;
  if v.published_before_audit and v.status = 'published' then
    perform set_config('avt.skill_transition', '1', true);
    update public.production_skill_versions
       set is_current = false
     where skill_id = v.skill_id and user_id = auth.uid() and is_current and id <> p_version_id;
    update public.production_skill_versions
       set is_current = true
     where id = p_version_id and user_id = auth.uid();
    return jsonb_build_object('id', p_version_id, 'is_current', true, 'already', false, 'published_before_audit', true);
  end if;
  if jsonb_array_length(coalesce(v.evidence->'render_ids', '[]'::jsonb))
     + jsonb_array_length(coalesce(v.evidence->'job_ids', '[]'::jsonb)) < 1
     or jsonb_array_length(coalesce(v.evidence->'asset_ids', '[]'::jsonb)) < 1 then
    raise exception 'This draft has no evidence of the work it came from.';
  end if;
  if v.author_id is null or length(trim(v.author_id)) = 0 then
    raise exception 'This draft has no recorded author. Log a new version.';
  end if;
  v_sha := coalesce(v.body_sha, public.avt_skill_body_sha(
    v.instructions, v.supported_tools, v.dependencies, v.examples, v.evidence, v.method_settings, v.free_settings
  ));
  select * into aud
  from public.skill_method_audits
  where skill_version_id = v.id and user_id = auth.uid() and body_sha = v_sha
  order by created_at desc
  limit 1;
  if aud.id is null or aud.result <> 'pass' or aud.auditor_id = v.author_id then
    raise exception 'publish requires a passing method audit';
  end if;
  if not exists (
    select 1 from public.skill_method_approvals a
    where a.skill_version_id = v.id
      and a.user_id = auth.uid()
      and a.audit_id = aud.id
      and a.body_sha = v_sha
      and a.approver_id <> v.author_id
  ) then
    raise exception 'publish requires Fendi''s approval';
  end if;
  perform set_config('avt.skill_transition', '1', true);
  update public.production_skill_versions
     set is_current = false
   where skill_id = v.skill_id and user_id = auth.uid() and is_current and id <> p_version_id;
  update public.production_skill_versions
     set status = 'published',
         is_current = true,
         published_at = coalesce(published_at, now())
   where id = p_version_id and user_id = auth.uid();
  return jsonb_build_object('id', p_version_id, 'is_current', true, 'already', false, 'published_before_audit', false);
end $$;

revoke all on function public.approve_skill_method(uuid, text, timestamptz) from public, anon;
grant execute on function public.approve_skill_method(uuid, text, timestamptz) to authenticated;
