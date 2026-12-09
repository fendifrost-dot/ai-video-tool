-- Queue a Blender job for the Mac Studio worker. Class C. NOT APPLIED by the agent.
--
-- APPLY ONLY IN LOVABLE'S SQL EDITOR on project qoyxgnkvjukovkrvdaiq.
-- Do not run this with the Supabase CLI. Do not open a Supabase dashboard.
--
-- Requires 20261120100000_putback_job_kind.sql already applied (job_kind includes 'blender',
-- and claim_edit_render_kinds exists). This file adds one function. It does not change a
-- policy, drop a column, or delete a row.
--
-- The method id is an allowlist slug. That is so a row cannot carry a shell command
-- (the edit worker's command-line hole). It is not a creative refusal: an unknown slug
-- is rejected as not a method name. The shot screen's checklist still lets him queue
-- a known method on any shot type.
--
-- Rollback: drop function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb);

create or replace function public.queue_blender_job(
  p_project_id uuid,
  p_shot_id uuid,
  p_method_id text,
  p_preflight jsonb,
  p_inputs jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a blender job';
  end if;
  if p_method_id is null or p_method_id !~ '^[a-z0-9-]{1,64}$' then
    raise exception 'method id is not a method name';
  end if;
  if p_method_id not in ('his-take-in-a-built-plate', 'meditate-crane') then
    raise exception 'method id is not a verified Blender method';
  end if;
  if p_inputs is not null and jsonb_typeof(p_inputs) <> 'object' then
    raise exception 'inputs must be an object';
  end if;
  if coalesce(p_inputs, '{}'::jsonb) ?| array['command', 'argv', 'shell', 'cmd'] then
    raise exception 'a job cannot carry a command';
  end if;
  if exists (
    select 1
    from jsonb_each_text(coalesce(p_inputs, '{}'::jsonb)) as field(key, value)
    where field.key in ('layers', 'model', 'passes', 'take_frames', 'placed_frames', 'homography', 'fold', 'fg_dir')
      and field.value <> ''
      and field.value ~ '(^/|\.\.|[\r\n;|&`$])'
  ) then
    raise exception 'an input path has to stay under the Studio root';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  if p_shot_id is not null and not exists (
    select 1 from public.shots where id = p_shot_id and project_id = p_project_id and user_id = v_uid
  ) then
    raise exception 'shot not found';
  end if;
  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', p_method_id,
      'shot_id', p_shot_id,
      'preflight', coalesce(p_preflight, '{}'::jsonb),
      'inputs', coalesce(p_inputs, '{}'::jsonb),
      'cost_usd', 0
    )
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb) from public, anon;
grant execute on function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb) to authenticated, service_role;
