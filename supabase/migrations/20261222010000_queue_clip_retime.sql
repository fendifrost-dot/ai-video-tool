-- A clip slowed down as an AVT job on the owner's Studio worker (method "clip-retime"). Class C (orchestration,
-- storage: files signed for a worker, a new asset filed from its result). Apply in Lovable's SQL editor on the AVT
-- project after the PR is merged. Not with the Supabase CLI.
--
-- Why: Fendi, 21 Dec 2026 (CMEW V1-01): the plate in super slow motion, about double its length, while his real
-- take plays at its own speed. The mask-in pairs a plate to the guide frame by frame and never retimes in silence,
-- so the slowed plate is made first, as its own asset, by this job: one ffmpeg command (motion-compensated
-- in-betweens, blended or repeated frames) on the Studio. $0. No provider is called.
--
-- The job carries one asset id and the retime's options (speed, method, out_fps), no path, no command. The source
-- must be the caller's, in the caller's project, and a video. The options are checked here for their shape and again,
-- in full, by the worker API at the claim (_shared/clipRetime.ts normalizeRetimeOptions). The same source with the
-- same options, already queued or running, is not queued twice.
--
-- Rollback: drop function public.queue_clip_retime(uuid, uuid, jsonb);

create or replace function public.queue_clip_retime(
  p_project_id uuid,
  p_source_asset_id uuid,
  p_options jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_type text;
  v_options jsonb := coalesce(p_options, '{}'::jsonb);
  v_key text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a retime';
  end if;
  if p_project_id is null or p_source_asset_id is null then
    raise exception 'project and source clip are both required';
  end if;
  if jsonb_typeof(v_options) <> 'object' then
    raise exception 'the retime''s options have to be an object';
  end if;
  for v_key in select jsonb_object_keys(v_options) loop
    if v_key not in ('speed', 'method', 'out_fps') then
      raise exception 'the retime has no option %: it takes speed, method and out_fps', v_key;
    end if;
  end loop;
  if v_options ? 'speed' and jsonb_typeof(v_options->'speed') not in ('number', 'null') then
    raise exception 'speed has to be a number from 0.1 to 1';
  end if;
  if jsonb_typeof(v_options->'speed') = 'number' and ((v_options->>'speed')::numeric < 0.1 or (v_options->>'speed')::numeric > 1) then
    raise exception 'speed has to be a number from 0.1 to 1';
  end if;
  if v_options ? 'method' and jsonb_typeof(v_options->'method') <> 'null' and coalesce(v_options->>'method', '') not in ('mci', 'blend', 'repeat') then
    raise exception 'method has to be mci, blend or repeat';
  end if;
  if v_options ? 'out_fps' and jsonb_typeof(v_options->'out_fps') not in ('number', 'null') then
    raise exception 'out_fps has to be a whole number from 1 to 120';
  end if;
  if length(v_options::text) > 300 then
    raise exception 'the retime''s options are too long';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  select a.asset_type::text into v_type
  from public.project_assets a
  where a.id = p_source_asset_id and a.project_id = p_project_id and a.user_id = v_uid;
  if v_type is null then
    raise exception 'source clip not found in this project';
  end if;
  if v_type not in ('reference_video', 'edited_clip', 'generated_clip') then
    raise exception 'the source has to be a video asset, not %', v_type;
  end if;

  select r.id into v_id
  from public.edit_renders r
  where r.user_id = v_uid
    and r.project_id = p_project_id
    and r.job_kind = 'blender'
    and r.status in ('queued', 'rendering')
    and r.settings->>'method_id' = 'clip-retime'
    and r.settings->>'source_asset_id' = p_source_asset_id::text
    and r.settings->'options' = v_options
  order by r.created_at desc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'clip-retime',
      'shot_id', null,
      'source_asset_id', p_source_asset_id,
      'options', v_options,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_clip_retime(uuid, uuid, jsonb) from public, anon;
grant execute on function public.queue_clip_retime(uuid, uuid, jsonb) to authenticated;

comment on function public.queue_clip_retime(uuid, uuid, jsonb) is
  'Queue a $0 slowed-down copy of one clip (ffmpeg: mci in-betweens, blended or repeated frames) for the owner''s Studio worker. Carries one asset id and the retime''s options, no path and no command.';

notify pgrst, 'reload schema';
