-- A take's matte as an AVT job on the owner's Studio worker (method "take-matte"). Class C (orchestration, storage:
-- files signed for a worker, a new asset filed from its result). Apply in Lovable's SQL editor on the AVT project
-- after the PR is merged. Not with the Supabase CLI.
--
-- Why: a take card in a shot guide or a mask-in needs matte_asset_id, a grey video, white where he is, made from that
-- very take file with the take's count of frames. Mattes came from Beeble's web app or matte-video-proxy (Fal). The
-- owner's rule (9 Dec 2026, build through AVT): a tool AVT lacks is built into AVT as a worker job. This door queues
-- the matte for the Studio worker, which runs SAM 3 (first frame) and MatAnyone2 (every frame), both open source and
-- local. $0. No provider is called.
--
-- The job carries one asset id and the matte's options (prompt, point, box, max_size, erode, dilate), no path, no
-- command. The take must be the caller's, in the caller's project, and a video. The options are checked here for
-- their shape and again, in full, by the worker API at the claim (_shared/takeMatte.ts normalizeMatteOptions). The
-- same take with the same options, already queued or running, is not queued twice.
--
-- Rollback: drop function public.queue_take_matte(uuid, uuid, jsonb);

create or replace function public.queue_take_matte(
  p_project_id uuid,
  p_take_asset_id uuid,
  p_options jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_take_type text;
  v_options jsonb := coalesce(p_options, '{}'::jsonb);
  v_key text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a matte';
  end if;
  if p_project_id is null or p_take_asset_id is null then
    raise exception 'project and take are both required';
  end if;
  if jsonb_typeof(v_options) <> 'object' then
    raise exception 'the matte''s options have to be an object';
  end if;
  for v_key in select jsonb_object_keys(v_options) loop
    if v_key not in ('prompt', 'point', 'box', 'max_size', 'erode', 'dilate') then
      raise exception 'the matte has no option %: it takes prompt, point, box, max_size, erode and dilate', v_key;
    end if;
  end loop;
  if v_options ? 'prompt' and jsonb_typeof(v_options->'prompt') not in ('string', 'null') then
    raise exception 'prompt has to be text';
  end if;
  if v_options ? 'point' and jsonb_typeof(v_options->'point') not in ('array', 'null') then
    raise exception 'point has to be [x, y]';
  end if;
  if v_options ? 'box' and jsonb_typeof(v_options->'box') not in ('array', 'null') then
    raise exception 'box has to be [x0, y0, x1, y1]';
  end if;
  if v_options ? 'max_size' and jsonb_typeof(v_options->'max_size') not in ('number', 'null') then
    raise exception 'max_size has to be a number of pixels';
  end if;
  if v_options ? 'erode' and jsonb_typeof(v_options->'erode') not in ('number', 'null') then
    raise exception 'erode has to be a number of pixels';
  end if;
  if v_options ? 'dilate' and jsonb_typeof(v_options->'dilate') not in ('number', 'null') then
    raise exception 'dilate has to be a number of pixels';
  end if;
  if length(v_options::text) > 1000 then
    raise exception 'the matte''s options are too long';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  select a.asset_type::text into v_take_type
  from public.project_assets a
  where a.id = p_take_asset_id and a.project_id = p_project_id and a.user_id = v_uid;
  if v_take_type is null then
    raise exception 'take not found in this project';
  end if;
  if v_take_type not in ('reference_video', 'edited_clip', 'generated_clip') then
    raise exception 'the take has to be a video asset, not %', v_take_type;
  end if;

  select r.id into v_id
  from public.edit_renders r
  where r.user_id = v_uid
    and r.project_id = p_project_id
    and r.job_kind = 'blender'
    and r.status in ('queued', 'rendering')
    and r.settings->>'method_id' = 'take-matte'
    and r.settings->>'take_asset_id' = p_take_asset_id::text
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
      'method_id', 'take-matte',
      'shot_id', null,
      'take_asset_id', p_take_asset_id,
      'options', v_options,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_take_matte(uuid, uuid, jsonb) from public, anon;
grant execute on function public.queue_take_matte(uuid, uuid, jsonb) to authenticated;

comment on function public.queue_take_matte(uuid, uuid, jsonb) is
  'Queue the $0 matte of one take (SAM 3 first frame, MatAnyone2 every frame) for the owner''s Studio worker. Carries one asset id and the matte''s options, no path and no command.';

notify pgrst, 'reload schema';
