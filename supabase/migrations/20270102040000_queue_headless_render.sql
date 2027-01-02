-- A headless Blender render of files the owner uploaded (method "headless-render"). Class C
-- (orchestration, storage). Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq after
-- the PR is merged. Not with the Supabase CLI.
--
-- Why: Claude on the Mac Studio still launched the Mac's own Blender for test and guide renders.
-- Those jobs now go through this door, pinned to gcp-l4-blender unless the caller names another
-- worker. The row carries asset ids and a structured request. It cannot carry a command, a host
-- path, or a shell string.
--
-- Existing Blender methods are unchanged. Untargeted jobs of those methods are claimed as before.
--
-- Rollback: drop function public.queue_headless_render(uuid, jsonb, text);

create or replace function public.queue_headless_render(
  p_project_id uuid,
  p_job jsonb,
  p_target_worker_id text default 'gcp-l4-blender'
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_job jsonb := coalesce(p_job, '{}'::jsonb);
  v_target text;
  v_file jsonb;
  v_asset uuid;
  v_key text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a headless render';
  end if;
  if p_project_id is null then
    raise exception 'project is required';
  end if;
  if jsonb_typeof(v_job) <> 'object' then
    raise exception 'the headless render request has to be an object';
  end if;
  if v_job ?| array['command', 'argv', 'shell', 'cmd'] then
    raise exception 'a job cannot carry a command';
  end if;
  for v_key in select jsonb_object_keys(v_job) loop
    if v_key not in ('files', 'blender', 'script_args', 'timeout_seconds') then
      raise exception 'the headless render has no field %', v_key;
    end if;
  end loop;
  if jsonb_typeof(v_job -> 'files') <> 'array' or jsonb_array_length(v_job -> 'files') < 1 or jsonb_array_length(v_job -> 'files') > 64 then
    raise exception 'files has to be a list of 1 to 64 uploaded assets';
  end if;
  if octet_length(v_job::text) > 20000 then
    raise exception 'the headless render request is too large';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  for v_file in select value from jsonb_array_elements(v_job -> 'files') loop
    if jsonb_typeof(v_file) <> 'object' then
      raise exception 'each file has to be an object';
    end if;
    begin
      v_asset := (v_file ->> 'asset_id')::uuid;
    exception when others then
      raise exception 'each file needs an asset_id';
    end;
    if not exists (
      select 1 from public.project_assets a
      where a.id = v_asset and a.project_id = p_project_id and a.user_id = v_uid
    ) then
      raise exception 'a named file is not an asset of this project';
    end if;
  end loop;
  v_target := public.normalize_blender_worker_id(coalesce(nullif(btrim(coalesce(p_target_worker_id, '')), ''), 'gcp-l4-blender'));

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings, target_worker_id
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'headless-render',
      'files', v_job -> 'files',
      'blender', coalesce(v_job -> 'blender', '{}'::jsonb),
      'script_args', coalesce(v_job -> 'script_args', '[]'::jsonb),
      'timeout_seconds', coalesce(v_job -> 'timeout_seconds', '1800'::jsonb),
      'cost_usd', 0
    ),
    v_target
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_headless_render(uuid, jsonb, text) from public, anon;
grant execute on function public.queue_headless_render(uuid, jsonb, text) to authenticated, service_role;

comment on function public.queue_headless_render(uuid, jsonb, text) is
  'Queue a $0 headless Blender render of uploaded project files. The row carries asset ids and a structured request, no path and no command. Default target_worker_id is gcp-l4-blender.';

notify pgrst, 'reload schema';
