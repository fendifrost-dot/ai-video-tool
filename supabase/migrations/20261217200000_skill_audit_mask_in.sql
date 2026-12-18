-- The skill audit reads a mask-in's own settings (Class C: skill review, security definer).
--
-- A mask-in render (edit_renders, method mask-in) keeps its finish (match, matte floor and ceiling, contact, wrap,
-- edge colour) on its mask_ins row, named by settings.mask_in_id, not on the render's settings. The audit compared a
-- skill's locked settings only with the render's settings, so every mask-in setting read as "missing" and a passing
-- audit of a mask-in skill was refused (Grok's audit of his-take-in-built-plate v4, 14 Dec 2026).
-- Now the render's record carries the mask-in's options as "mask_in", and a setting is looked up there and in its
-- "finish" block as well. Only the caller's own mask_ins row is read. The rest of the function is unchanged
-- (checked against the live definition before this change).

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
    when jsonb_typeof(p_settings->'mask_in') = 'object' and (p_settings->'mask_in') ? p_key then p_settings->'mask_in'->>p_key
    when jsonb_typeof(p_settings->'mask_in'->'finish') = 'object' and (p_settings->'mask_in'->'finish') ? p_key then p_settings->'mask_in'->'finish'->>p_key
    else null
  end
$$;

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
  -- A mask-in render keeps its finish on its mask_ins row, not on the render: carry it in as "mask_in".
  select coalesce(jsonb_agg(
           coalesce(r.settings, '{}'::jsonb)
           || case when m.id is null then '{}'::jsonb else jsonb_build_object('mask_in', coalesce(m.options, '{}'::jsonb)) end
         ), '[]'::jsonb)
    into v_records
  from public.edit_renders r
  left join public.mask_ins m
    on m.user_id = v_uid
   and m.id::text = r.settings->>'mask_in_id'
  where r.user_id = v_uid and r.id = any(v_render_ids);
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

revoke all on function public.avt_lookup_setting(jsonb, text) from public, anon;
grant execute on function public.avt_lookup_setting(jsonb, text) to authenticated, service_role;
