-- Crane subject, and letting the owner read a Blender job. Class C. NOT APPLIED by the agent
-- until this file is run in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq.
-- Do not run this with the Supabase CLI. Do not open a Supabase dashboard.
--
-- 1. queue_blender_job also checks fg_dir, the same relative-path rule as the plate.
-- 2. edit_renders_owner also shows a blender row that has no edit sequence, when the
--    project is the caller's. A put-back stays behind putback_job. No other policy changes.
-- 3. Backfill project_assets.shot_id from a blender job's settings.shot_id, where the
--    shot is in the same project and belongs to the same user. Rows with no shot stay null.
--
-- Rollback: re-apply queue_blender_job from 20261209200000_shots_crane_json.sql, then
-- re-apply edit_renders_owner from 20261018020000_edit_sequences.sql. The backfill
-- is a data correction; leave the shot ids in place.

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
    where field.key in (
        'layers', 'model', 'passes', 'take_frames', 'placed_frames', 'homography', 'fold', 'fg_dir',
        'plate', 'clean', 'cards'
      )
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

drop policy if exists edit_renders_owner on public.edit_renders;
create policy edit_renders_owner on public.edit_renders
  for all to authenticated
  using (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind = 'blender'
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  )
  with check (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind = 'blender'
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  );

update public.project_assets a
set shot_id = s.id
from public.edit_renders r
join public.shots s on s.id = (r.settings->>'shot_id')::uuid
where r.output_asset_id = a.id
  and r.job_kind = 'blender'
  and a.shot_id is null
  and r.settings->>'shot_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and s.project_id = a.project_id
  and s.user_id = a.user_id;
