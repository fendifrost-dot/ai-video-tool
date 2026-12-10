-- Skill method audit. Class C. Apply in Lovable's SQL editor on project
-- qoyxgnkvjukovkrvdaiq. Do not use the Supabase CLI.
--
-- A new production skill is published only when three things are true:
-- a passing validation, a passing audit by someone other than the author
-- against this exact version, and Fendi's approval (in the app, or a
-- designated approver with his exact words and the time he said them).
-- The author cannot audit. The author and the auditor cannot approve.
-- Versions already published stay published and are marked as legacy.
-- Creative per-shot settings listed in free_settings are not compared.

alter table public.production_skill_versions
  add column if not exists evidence jsonb not null default '{}'::jsonb,
  add column if not exists method_settings jsonb not null default '{}'::jsonb,
  add column if not exists free_settings jsonb not null default '[]'::jsonb,
  add column if not exists author_id text,
  add column if not exists author_label text,
  add column if not exists published_before_audit boolean not null default false,
  add column if not exists body_sha text;

alter table public.production_skill_versions
  drop constraint if exists production_skill_versions_status_check;

alter table public.production_skill_versions
  add constraint production_skill_versions_status_check
  check (status in ('draft', 'audited', 'approved', 'published'));

create or replace function public.avt_skill_body_sha(
  p_instructions text,
  p_supported_tools jsonb,
  p_dependencies jsonb,
  p_examples jsonb,
  p_evidence jsonb,
  p_method_settings jsonb,
  p_free_settings jsonb
) returns text
language sql
immutable
as $$
  select encode(extensions.digest(convert_to(
    coalesce(p_instructions, '') || E'\n~\n' ||
    coalesce((
      select string_agg(value, ',' order by value)
      from jsonb_array_elements_text(coalesce(p_supported_tools, '[]'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce((
      select string_agg((value->>'name') || (value->>'constraint'), ',' order by (value->>'name'))
      from jsonb_array_elements(coalesce(p_dependencies, '[]'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce(p_examples, '[]'::jsonb)::text || E'\n~\n' ||
    coalesce((
      select string_agg(value, ',' order by value)
      from jsonb_array_elements_text(coalesce(p_evidence->'render_ids', '[]'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce((
      select string_agg(value, ',' order by value)
      from jsonb_array_elements_text(coalesce(p_evidence->'job_ids', '[]'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce((
      select string_agg(value, ',' order by value)
      from jsonb_array_elements_text(coalesce(p_evidence->'asset_ids', '[]'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce((
      select string_agg(key || '=' || value, E'\n' order by key)
      from jsonb_each_text(coalesce(p_method_settings, '{}'::jsonb))
    ), '') || E'\n~\n' ||
    coalesce((
      select string_agg(value, ',' order by value)
      from jsonb_array_elements_text(coalesce(p_free_settings, '[]'::jsonb))
    ), '')
  , 'utf8'), 'sha256'), 'hex')
$$;

create or replace function public.avt_lookup_setting(p_settings jsonb, p_key text)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_settings, '{}'::jsonb) ? p_key then p_settings->>p_key
    when jsonb_typeof(p_settings->'plan') = 'object' and (p_settings->'plan') ? p_key then p_settings->'plan'->>p_key
    when jsonb_typeof(p_settings->'settings') = 'object' and (p_settings->'settings') ? p_key then p_settings->'settings'->>p_key
    when jsonb_typeof(p_settings->'inputs') = 'object' and (p_settings->'inputs') ? p_key then p_settings->'inputs'->>p_key
    else null
  end
$$;

create or replace function public.avt_method_diff(p_method jsonb, p_records jsonb)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_key text;
  v_expected text;
  v_rec jsonb;
  v_actual text;
  v_missed boolean;
  v_conflict boolean;
  v_recorded text;
  v_matched jsonb := '[]'::jsonb;
  v_differed jsonb := '[]'::jsonb;
  v_missing jsonb := '[]'::jsonb;
begin
  for v_key, v_expected in
    select key, value from jsonb_each_text(coalesce(p_method, '{}'::jsonb))
  loop
    v_missed := false;
    v_conflict := false;
    v_recorded := '';
    if jsonb_array_length(coalesce(p_records, '[]'::jsonb)) = 0 then
      v_missed := true;
    end if;
    for v_rec in
      select value from jsonb_array_elements(coalesce(p_records, '[]'::jsonb))
    loop
      v_actual := public.avt_lookup_setting(v_rec, v_key);
      if v_actual is null then
        v_missed := true;
      elsif v_actual is distinct from v_expected then
        v_conflict := true;
        v_recorded := v_actual;
      end if;
    end loop;
    if v_conflict then
      v_differed := v_differed || jsonb_build_array(jsonb_build_object('item', v_key, 'draft', v_expected, 'recorded', v_recorded));
    elsif v_missed then
      v_missing := v_missing || jsonb_build_array(jsonb_build_object('item', v_key, 'detail', 'not on every evidence job'));
    else
      v_matched := v_matched || jsonb_build_array(jsonb_build_object('item', v_key, 'draft', v_expected, 'recorded', v_expected));
    end if;
  end loop;
  return jsonb_build_object('matched', v_matched, 'differed', v_differed, 'missing', v_missing);
end $$;

revoke all on function public.avt_skill_body_sha(text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
revoke all on function public.avt_lookup_setting(jsonb, text) from public, anon;
revoke all on function public.avt_method_diff(jsonb, jsonb) from public, anon;
grant execute on function public.avt_skill_body_sha(text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.avt_lookup_setting(jsonb, text) to authenticated, service_role;
grant execute on function public.avt_method_diff(jsonb, jsonb) to authenticated, service_role;

update public.production_skill_versions
set published_before_audit = true
where status = 'published'
  and published_before_audit = false;

update public.production_skill_versions
set body_sha = public.avt_skill_body_sha(
  instructions, supported_tools, dependencies, examples, evidence, method_settings, free_settings
)
where body_sha is null;

create table if not exists public.skill_method_audits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_version_id uuid not null references public.production_skill_versions (id) on delete cascade,
  body_sha text not null,
  result text not null check (result in ('pass', 'fail')),
  matched jsonb not null default '[]'::jsonb,
  differed jsonb not null default '[]'::jsonb,
  missing jsonb not null default '[]'::jsonb,
  computed jsonb not null default '{}'::jsonb,
  summary text not null,
  auditor_id text not null,
  auditor_label text not null,
  created_at timestamptz not null default now(),
  constraint skill_method_audit_summary_len check (char_length(trim(summary)) >= 20)
);

create index if not exists skill_method_audits_version_idx
  on public.skill_method_audits (skill_version_id, created_at desc);

create table if not exists public.skill_method_approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill_version_id uuid not null references public.production_skill_versions (id) on delete cascade,
  audit_id uuid not null references public.skill_method_audits (id),
  body_sha text not null,
  approver_id text not null,
  approver_label text not null,
  fendi_words text,
  instructed_at timestamptz,
  display text not null,
  created_at timestamptz not null default now()
);

create index if not exists skill_method_approvals_version_idx
  on public.skill_method_approvals (skill_version_id, created_at desc);

alter table public.skill_method_audits enable row level security;
alter table public.skill_method_approvals enable row level security;

drop policy if exists skill_method_audits_read on public.skill_method_audits;
create policy skill_method_audits_read on public.skill_method_audits
  for select using (user_id = auth.uid());

drop policy if exists skill_method_approvals_read on public.skill_method_approvals;
create policy skill_method_approvals_read on public.skill_method_approvals
  for select using (user_id = auth.uid());

grant select on public.skill_method_audits to authenticated;
grant select on public.skill_method_approvals to authenticated;

create or replace function public.avt_stamp_skill_version()
returns trigger
language plpgsql
as $$
begin
  new.body_sha := public.avt_skill_body_sha(
    new.instructions, new.supported_tools, new.dependencies, new.examples,
    new.evidence, new.method_settings, new.free_settings
  );
  return new;
end $$;

drop trigger if exists production_skill_versions_stamp on public.production_skill_versions;
create trigger production_skill_versions_stamp
  before insert on public.production_skill_versions
  for each row execute function public.avt_stamp_skill_version();

create or replace function public.guard_published_skill_version()
returns trigger
language plpgsql
as $$
begin
  if new.instructions is distinct from old.instructions
     or new.supported_tools is distinct from old.supported_tools
     or new.dependencies is distinct from old.dependencies
     or new.examples is distinct from old.examples
     or new.changelog is distinct from old.changelog
     or new.preview_asset_id is distinct from old.preview_asset_id
     or new.test_result_asset_id is distinct from old.test_result_asset_id
     or new.version_number is distinct from old.version_number
     or new.skill_id is distinct from old.skill_id
     or new.user_id is distinct from old.user_id
     or new.parameter_schema is distinct from old.parameter_schema
     or new.evidence is distinct from old.evidence
     or new.method_settings is distinct from old.method_settings
     or new.free_settings is distinct from old.free_settings
     or new.author_id is distinct from old.author_id
     or new.author_label is distinct from old.author_label
     or new.published_before_audit is distinct from old.published_before_audit
     or new.body_sha is distinct from old.body_sha
  then
    raise exception 'A skill version cannot be edited. Log a new draft. Its audit and approval start over.';
  end if;
  if (
    new.status is distinct from old.status
    or new.is_current is distinct from old.is_current
    or new.published_at is distinct from old.published_at
  ) and current_setting('avt.skill_transition', true) is distinct from '1'
  then
    raise exception 'Skill status changes go through the audit, Fendi''s approval, and publish.';
  end if;
  return new;
end $$;

create or replace function public.record_skill_method_audit(
  p_version_id uuid,
  p_result text,
  p_matched jsonb,
  p_differed jsonb,
  p_missing jsonb,
  p_summary text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  v public.production_skill_versions%rowtype;
  v_actor text;
  v_label text;
  v_sha text;
  v_render_ids uuid[];
  v_job_ids uuid[];
  v_asset_ids uuid[];
  v_found int;
  v_records jsonb := '[]'::jsonb;
  v_diff jsonb;
  v_id uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if p_result not in ('pass', 'fail') then
    raise exception 'result must be "pass" or "fail"';
  end if;
  if p_summary is null or char_length(trim(p_summary)) < 20 then
    raise exception 'The audit needs a plain-words summary for Fendi.';
  end if;
  if jsonb_typeof(coalesce(p_matched, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_differed, '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_missing, '[]'::jsonb)) <> 'array' then
    raise exception 'matched, differed, and missing must be lists';
  end if;
  select * into v from public.production_skill_versions where id = p_version_id and user_id = v_uid;
  if v.id is null then
    raise exception 'skill version not found';
  end if;
  if v.status = 'published' then
    raise exception 'This version is already published.';
  end if;
  if v.author_id is null or length(trim(v.author_id)) = 0 then
    raise exception 'This draft has no recorded author. Log a new version.';
  end if;
  v_actor := coalesce(v_cred::text, v_uid::text);
  if v_actor = v.author_id then
    raise exception 'The agent that logged this draft cannot audit it.';
  end if;
  if jsonb_array_length(coalesce(v.evidence->'render_ids', '[]'::jsonb))
     + jsonb_array_length(coalesce(v.evidence->'job_ids', '[]'::jsonb)) < 1
     or jsonb_array_length(coalesce(v.evidence->'asset_ids', '[]'::jsonb)) < 1 then
    raise exception 'This draft has no evidence of the work it came from.';
  end if;
  select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
    into v_render_ids
  from jsonb_array_elements_text(coalesce(v.evidence->'render_ids', '[]'::jsonb));
  select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
    into v_job_ids
  from jsonb_array_elements_text(coalesce(v.evidence->'job_ids', '[]'::jsonb));
  select coalesce(array_agg(distinct value::uuid), '{}'::uuid[])
    into v_asset_ids
  from jsonb_array_elements_text(coalesce(v.evidence->'asset_ids', '[]'::jsonb));
  select count(*) into v_found from public.edit_renders where user_id = v_uid and id = any(v_render_ids);
  if v_found <> coalesce(cardinality(v_render_ids), 0) then
    raise exception 'An evidence render was not found.';
  end if;
  select count(*) into v_found from public.provider_jobs where user_id = v_uid and id = any(v_job_ids);
  if v_found <> coalesce(cardinality(v_job_ids), 0) then
    raise exception 'An evidence job was not found.';
  end if;
  select count(*) into v_found from public.project_assets where user_id = v_uid and id = any(v_asset_ids);
  if v_found <> coalesce(cardinality(v_asset_ids), 0) then
    raise exception 'An evidence asset was not found.';
  end if;
  select coalesce(jsonb_agg(coalesce(settings, '{}'::jsonb)), '[]'::jsonb)
    into v_records
  from public.edit_renders
  where user_id = v_uid and id = any(v_render_ids);
  v_records := v_records || coalesce((
    select jsonb_agg(coalesce(request_payload_json, '{}'::jsonb))
    from public.provider_jobs
    where user_id = v_uid and id = any(v_job_ids)
  ), '[]'::jsonb);
  v_diff := public.avt_method_diff(v.method_settings, v_records);
  if p_result = 'pass' then
    if jsonb_array_length(v_diff->'differed') > 0 or jsonb_array_length(v_diff->'missing') > 0 then
      raise exception 'A pass cannot stand while the recorded job settings differ from the draft.';
    end if;
    if jsonb_array_length(coalesce(p_differed, '[]'::jsonb)) > 0 or jsonb_array_length(coalesce(p_missing, '[]'::jsonb)) > 0 then
      raise exception 'A passing audit cannot also list differences or missing steps.';
    end if;
    if jsonb_array_length(coalesce(p_matched, '[]'::jsonb)) < 1 then
      raise exception 'A passing audit has to say what matched.';
    end if;
  end if;
  if v_cred is null then
    v_label := 'Fendi';
  else
    select label into v_label from public.batch_credentials where id = v_cred;
  end if;
  v_sha := coalesce(v.body_sha, public.avt_skill_body_sha(
    v.instructions, v.supported_tools, v.dependencies, v.examples, v.evidence, v.method_settings, v.free_settings
  ));
  insert into public.skill_method_audits (
    user_id, skill_version_id, body_sha, result, matched, differed, missing, computed, summary, auditor_id, auditor_label
  ) values (
    v_uid, v.id, v_sha, p_result,
    coalesce(p_matched, '[]'::jsonb), coalesce(p_differed, '[]'::jsonb), coalesce(p_missing, '[]'::jsonb),
    v_diff, trim(p_summary), v_actor, coalesce(v_label, 'agent')
  ) returning id into v_id;
  v_status := case when p_result = 'pass' then 'audited' else 'draft' end;
  perform set_config('avt.skill_transition', '1', true);
  update public.production_skill_versions
     set status = v_status
   where id = v.id and user_id = v_uid;
  return jsonb_build_object(
    'id', v_id,
    'result', p_result,
    'status', v_status,
    'body_sha', v_sha,
    'auditor_id', v_actor,
    'computed', v_diff,
    'summary', trim(p_summary)
  );
end $$;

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
  if v_actor = aud.auditor_id then
    raise exception 'The agent that audited this draft cannot approve it.';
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
      and a.approver_id <> aud.auditor_id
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

revoke all on function public.record_skill_method_audit(uuid, text, jsonb, jsonb, jsonb, text) from public, anon;
revoke all on function public.approve_skill_method(uuid, text, timestamptz) from public, anon;
grant execute on function public.record_skill_method_audit(uuid, text, jsonb, jsonb, jsonb, text) to authenticated;
grant execute on function public.approve_skill_method(uuid, text, timestamptz) to authenticated;
