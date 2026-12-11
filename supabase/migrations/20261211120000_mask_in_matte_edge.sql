-- Mask-in: two more numbers of the outline finish, matte_floor and matte_ceiling (11 Dec 2026).
--
-- What they are: a remap of the card pass's alpha, alpha' = clamp((alpha - floor) / (ceiling - floor), 0, 1), on
-- his WHOLE outline, on every frame by itself, before he is laid over the plate. It is a broad refine of the
-- matte's soft edge. It is not a touch-up of one place (an ear), and it does nothing across time. Off at 0 and
-- 1, which is what a mask-in gets when it does not ask: the matte is then used as it came, as before.
--
-- Why: on Meditate B1 the push-in ends with his take shown at 1.82 times its own size. The matte's soft edge is
-- about 7 take pixels wide, so about 13 pixels on screen, and the rim of his ear and his earring sit inside it
-- and fade (docs/recipes/GUIDE_TO_SEEDANCE.md, "The first run"). Fendi, 10 Dec 2026: "Please fix the mask on my
-- ear as well". A result made with these on is a test until he judges it (docs/PROBLEM_INDEX.md: "a matte fix
-- only as a test shown to Fendi"). A floor over 0 makes the faintest part of his soft edge clear, which is what
-- a choke does to that part; the job's report says so in words.
--
-- What changes here: only the door's list of finish numbers. The function is the one in
-- 20261211000000_mask_ins.sql with two more `when` rows and its sentences updated; the same signature, the same
-- security definer and search_path, the same grants. The bounds are the worker's and the edge function's
-- (workers/blender/maskIn.mjs MASK_IN_BOUNDS; supabase/functions/_shared/maskInJob.test.ts reads this file and
-- holds the two together). The two bounds keep the ceiling at least 0.1 above the floor by themselves.
--
-- No table, column, policy or grant is added or changed. Safe to run twice.

create or replace function public.queue_mask_in(
  p_guide_id uuid,
  p_plate_asset_id uuid,
  p_options jsonb default '{}'::jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_options jsonb := coalesce(p_options, '{}'::jsonb);
  v_finish jsonb;
  v_key text;
  v_value jsonb;
  v_low numeric;
  v_high numeric;
  v_project uuid;
  v_shot uuid;
  v_revision integer;
  v_people jsonb;
  v_cards integer;
  v_plate_type text;
  v_count integer;
  v_live record;
  v_mask uuid;
  v_job uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a mask-in';
  end if;
  if p_guide_id is null then
    raise exception 'the guide is required';
  end if;
  if p_plate_asset_id is null then
    raise exception 'the plate is required: the id of a video asset of this project';
  end if;

  -- ---- the options, held to the bounds the edge function and the worker hold them to
  if jsonb_typeof(v_options) <> 'object' then
    raise exception 'the options have to be a JSON record';
  end if;
  if octet_length(v_options::text) > 2000 then
    raise exception 'the options are too large';
  end if;
  for v_key in select jsonb_object_keys(v_options) loop
    if v_key not in ('frame_map', 'take_frame_map', 'finish', 'note') then
      raise exception 'the options have no "%": they are frame_map, take_frame_map, finish and note', v_key;
    end if;
  end loop;
  if v_options ? 'frame_map' and jsonb_typeof(v_options -> 'frame_map') <> 'null' then
    if jsonb_typeof(v_options -> 'frame_map') <> 'string' or (v_options ->> 'frame_map') not in ('index', 'nearest') then
      raise exception 'frame_map has to be "index" or "nearest", or left out';
    end if;
  end if;
  if v_options ? 'take_frame_map' and jsonb_typeof(v_options -> 'take_frame_map') <> 'null' then
    if jsonb_typeof(v_options -> 'take_frame_map') <> 'string' or (v_options ->> 'take_frame_map') <> 'index' then
      raise exception 'take_frame_map has to be "index", or left out';
    end if;
  end if;
  if v_options ? 'note' and jsonb_typeof(v_options -> 'note') <> 'null' then
    if jsonb_typeof(v_options -> 'note') <> 'string' or char_length(v_options ->> 'note') > 400 then
      raise exception 'the note has to be text of at most 400 characters';
    end if;
  end if;
  if v_options ? 'finish' and jsonb_typeof(v_options -> 'finish') <> 'null' then
    v_finish := v_options -> 'finish';
    if jsonb_typeof(v_finish) <> 'object' then
      raise exception 'finish has to be a JSON record';
    end if;
    for v_key, v_value in select * from jsonb_each(v_finish) loop
      -- the same bounds as workers/blender/maskIn.mjs MASK_IN_BOUNDS. A mask-in does not hold, fill or re-key
      -- his matte. matte_floor and matte_ceiling firm its soft edge only when a render asks (0 and 1: as it came).
      case v_key
        when 'edge_colour' then v_low := 0; v_high := 12;
        when 'edge_tween' then v_low := 0; v_high := 24;
        when 'wrap' then v_low := 0; v_high := 0.15;
        when 'grain' then v_low := 0; v_high := 8;
        when 'grain_size' then v_low := 0.3; v_high := 3;
        when 'vignette' then v_low := 0; v_high := 0.6;
        when 'matte_floor' then v_low := 0; v_high := 0.4;
        when 'matte_ceiling' then v_low := 0.5; v_high := 1;
        else
          raise exception 'finish has no "%": it has edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor and matte_ceiling', v_key;
      end case;
      -- two steps: SQL does not promise to read the left side of an "or" first, and text is not cast to a number
      if jsonb_typeof(v_value) <> 'number' then
        raise exception 'finish.% has to be a number from % to %', v_key, v_low, v_high;
      end if;
      if (v_value #>> '{}')::numeric < v_low or (v_value #>> '{}')::numeric > v_high then
        raise exception 'finish.% has to be a number from % to %', v_key, v_low, v_high;
      end if;
    end loop;
  end if;

  -- two calls at the same moment are answered one after the other, so the second one finds the first one's job
  perform pg_advisory_xact_lock(hashtextextended('queue_mask_in:' || p_guide_id::text, 0));

  -- ---- the guide: this user's, with a shot that is still there, and exactly one take card
  select g.project_id, g.shot_id, g.spec_revision, g.spec -> 'people'
    into v_project, v_shot, v_revision, v_people
  from public.shot_guides g
  where g.id = p_guide_id and g.user_id = v_uid
  for update;
  if not found then
    raise exception 'shot guide not found';
  end if;
  if not exists (select 1 from public.video_projects where id = v_project and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  if not exists (select 1 from public.shots where id = v_shot and user_id = v_uid and project_id = v_project) then
    raise exception 'shot not found in this project';
  end if;
  select count(*) into v_cards
  from jsonb_array_elements(case when jsonb_typeof(v_people) = 'array' then v_people else '[]'::jsonb end) p
  where p ->> 'kind' = 'take_card';
  if v_cards <> 1 then
    raise exception 'a mask-in lays one take card over a plate, and this guide has %. Save the guide with one take card, then queue the mask-in.', v_cards;
  end if;

  -- ---- the plate: a video asset of this user's, in the guide's project
  select a.asset_type into v_plate_type
  from public.project_assets a
  where a.id = p_plate_asset_id and a.user_id = v_uid and a.project_id = v_project;
  if not found then
    raise exception 'plate not found in this project: the plate is the id of a video asset of the guide''s project';
  end if;
  -- an asset with no type is not a video
  if v_plate_type is null or v_plate_type not in ('reference_video', 'edited_clip', 'generated_clip') then
    raise exception 'the plate has to be a video asset of this project; this asset is %', coalesce(v_plate_type, 'of no type');
  end if;

  -- the same mask-in asked for twice while the first is still waiting or rendering is one mask-in
  select m.id, m.job_id into v_live
  from public.mask_ins m
  join public.edit_renders r on r.id = m.job_id and r.user_id = v_uid and r.status in ('queued', 'rendering')
  where m.guide_id = p_guide_id and m.user_id = v_uid and m.status in ('queued', 'rendering')
    and m.spec_revision = v_revision and m.plate_asset_id = p_plate_asset_id and m.options = v_options
  order by m.created_at desc
  limit 1;
  if found then
    return v_live.job_id;
  end if;

  select count(*) into v_count from public.mask_ins where user_id = v_uid and guide_id = p_guide_id;
  if v_count >= 40 then
    raise exception 'this guide already has 40 mask-ins. Delete one first.';
  end if;

  insert into public.mask_ins (user_id, project_id, guide_id, spec_revision, shot_id, plate_asset_id, options, status)
  values (v_uid, v_project, p_guide_id, v_revision, v_shot, p_plate_asset_id, v_options, 'queued')
  returning id into v_mask;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, v_project, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'mask-in',
      'mask_in_id', v_mask,
      'guide_id', p_guide_id,
      'spec_revision', v_revision,
      'shot_id', v_shot,
      'plate_asset_id', p_plate_asset_id,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_job;

  update public.mask_ins set job_id = v_job, updated_at = now() where id = v_mask;
  return v_job;
end $$;

revoke all on function public.queue_mask_in(uuid, uuid, jsonb) from public, anon;
grant execute on function public.queue_mask_in(uuid, uuid, jsonb) to authenticated;

comment on function public.queue_mask_in(uuid, uuid, jsonb) is
  'Queue the $0 mask-in of a shot guide''s one take card over a plate (a video asset of the guide''s project), for the owner''s Studio worker: his real take on one flat card rendered through the guide''s camera and laid over the plate frame by frame, a silent clip, five stills and a report with the proof. Options: frame_map (index or nearest, for a plate that is not 24 frames a second), take_frame_map (index, for a take that is not 24 frames a second), finish (edge_colour, edge_tween, wrap, grain, grain_size, vignette, and matte_floor and matte_ceiling, which firm the soft edge of his whole matte on every frame only when asked: 0 and 1 leave it as it came), note. Makes the mask_ins row and the job; the job carries the mask-in id, no path and no command. Returns the job id.';

notify pgrst, 'reload schema';
