-- Mask-in: the plate's sky brought to a given colour (options.finish sky_r, sky_g, sky_b, sky_amount, sky_reach),
-- 11 Dec 2026.
--
-- Five more numbers of the finish, all on the PLATE and none on his take:
--   sky_r, sky_g, sky_b   the colour the plate's sky is brought to, sRGB, each 0 to 1. One colour: all three or none.
--   sky_amount            how much of the shift is applied, 0 to 1. 0 is off. Left out with a colour given, the
--                         edge function and the worker read it as 1 (workers/blender/maskIn.mjs).
--   sky_reach             how far from the plate's own sky colour the key goes, 8 to 60 (a colour distance in
--                         CIE Lab). Left out, it is 26.
--
-- What the worker does with them: once for a render it measures the plate's own sky colour (the smooth part of the
-- top 30% of the plate, on a few plate frames); then on every plate frame the pixels whose colour is near that one
-- are moved toward the colour asked, before the gain, before his shadow and before he is laid over the plate. It
-- shifts colour. It does not draw clouds, and anything else in the plate of the sky's colour moves with it. A plate
-- with no sky to read is left as it is and the report says so. A result made with it is a test until the owner
-- judges it.
--
-- Why: on Meditate scene 1 one plate came back with a deep blue sky and the others with a pale haze. The three
-- scene gains move the whole plate; nothing brought one plate's sky to the others'.
--
-- What changes here: only the door. The function is the one in 20261211200000_mask_in_matte_shapes.sql with five
-- more rows in the finish's bounds, one variable (v_sky), the two rules between the two "sky" markers (all three
-- colour numbers or none; no amount without a colour), and its sentences updated; the same signature, the same
-- security definer and search_path, the same grants. supabase/functions/_shared/maskInJob.test.ts reads this file
-- and holds it to the worker's rules.
--
-- Going live (workers/blender/README.md, "Bringing the sky numbers live"): this migration alone is safe at any
-- time: it only lets five more keys through the door, and a mask-in that names none of them is queued as before.
-- The edge functions (edit-render-worker-api, avt-mcp) and the Studio worker are another matter. They change
-- together, in ONE window with no mask-in queued or running: a stored finish is handed to the worker with every
-- number filled in (eighteen, not thirteen), so in between an old worker refuses every mask-in the new edge
-- function hands it, and an old edge function refuses every report the new worker sends, sky asked or not.
-- Anything refused in that window cost $0 and is queued again.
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
  v_shapes jsonb;
  v_shape jsonb;
  v_point jsonb;
  v_i integer;
  v_shape_last integer;
  v_sky integer;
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
  if octet_length(v_options::text) > 16000 then
    raise exception 'the options are too large';
  end if;
  for v_key in select jsonb_object_keys(v_options) loop
    if v_key not in ('frame_map', 'take_frame_map', 'finish', 'matte_shapes', 'note') then
      raise exception 'the options have no "%": they are frame_map, take_frame_map, finish, matte_shapes and note', v_key;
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
      -- scene_gain_r/g/b bring the PLATE to his white (1: off) and shadow lays his shadow on the plate (0: off),
      -- shadow_soft being the sun's width in degrees. Both change the plate, not his take's pixels.
      -- sky_r/g/b are the colour the PLATE's sky is brought to (sRGB, 0 to 1), sky_amount how much of the shift
      -- (0: off) and sky_reach how far from the plate's own sky colour the key goes. They change the plate too.
      case v_key
        when 'edge_colour' then v_low := 0; v_high := 12;
        when 'edge_tween' then v_low := 0; v_high := 24;
        when 'wrap' then v_low := 0; v_high := 0.15;
        when 'grain' then v_low := 0; v_high := 8;
        when 'grain_size' then v_low := 0.3; v_high := 3;
        when 'vignette' then v_low := 0; v_high := 0.6;
        when 'matte_floor' then v_low := 0; v_high := 0.4;
        when 'matte_ceiling' then v_low := 0.5; v_high := 1;
        when 'scene_gain_r' then v_low := 0.2; v_high := 2;
        when 'scene_gain_g' then v_low := 0.2; v_high := 2;
        when 'scene_gain_b' then v_low := 0.2; v_high := 2;
        when 'shadow' then v_low := 0; v_high := 0.9;
        when 'shadow_soft' then v_low := 0; v_high := 12;
        when 'sky_r' then v_low := 0; v_high := 1;
        when 'sky_g' then v_low := 0; v_high := 1;
        when 'sky_b' then v_low := 0; v_high := 1;
        when 'sky_amount' then v_low := 0; v_high := 1;
        when 'sky_reach' then v_low := 8; v_high := 60;
        else
          raise exception 'finish has no "%": it has edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor, matte_ceiling, scene_gain_r, scene_gain_g, scene_gain_b, shadow, shadow_soft, sky_r, sky_g, sky_b, sky_amount and sky_reach', v_key;
      end case;
      -- two steps: SQL does not promise to read the left side of an "or" first, and text is not cast to a number
      if jsonb_typeof(v_value) <> 'number' then
        raise exception 'finish.% has to be a number from % to %', v_key, v_low, v_high;
      end if;
      if (v_value #>> '{}')::numeric < v_low or (v_value #>> '{}')::numeric > v_high then
        raise exception 'finish.% has to be a number from % to %', v_key, v_low, v_high;
      end if;
    end loop;
    -- ---- sky: sky_r, sky_g and sky_b are one colour, all three or none, and an amount with no colour has nothing
    -- to bring the plate's sky to (workers/blender/maskIn.mjs validateMaskInOptions holds the same two rules). Every
    -- value was held to a number in its bounds by the loop above, so the read of sky_amount cannot fail here.
    v_sky := (v_finish ? 'sky_r')::integer + (v_finish ? 'sky_g')::integer + (v_finish ? 'sky_b')::integer;
    if v_sky not in (0, 3) then
      raise exception 'finish.sky_r, sky_g and sky_b are one colour (the colour the plate''s sky is brought to): give all three, or none';
    end if;
    if v_sky = 0 and v_finish ? 'sky_amount' then
      if (v_finish ->> 'sky_amount')::numeric > 0 then
        raise exception 'finish.sky_amount is given and no sky colour is: give sky_r, sky_g and sky_b (each 0 to 1) with it, or leave it out';
      end if;
    end if;
    -- ---- end of sky
  end if;

  -- ---- matte_shapes: hand-given polygons on his matte, held to the bounds workers/blender/maskIn.mjs maskInShapesOf
  -- holds them to. Each test is its own statement: SQL does not promise to read the left side of an "or" first.
  if v_options ? 'matte_shapes' and jsonb_typeof(v_options -> 'matte_shapes') <> 'null' then
    v_shapes := v_options -> 'matte_shapes';
    if jsonb_typeof(v_shapes) <> 'array' then
      raise exception 'matte_shapes has to be a list of shapes';
    end if;
    if jsonb_array_length(v_shapes) > 8 then
      raise exception 'matte_shapes holds % shapes; 8 is the most', jsonb_array_length(v_shapes);
    end if;
    for v_i in 0 .. jsonb_array_length(v_shapes) - 1 loop
      v_shape := v_shapes -> v_i;
      if jsonb_typeof(v_shape) <> 'object' then
        raise exception 'matte_shapes[%] has to be a record: op, polygon, feather, frames', v_i;
      end if;
      for v_key in select jsonb_object_keys(v_shape) loop
        if v_key not in ('op', 'polygon', 'feather', 'frames') then
          raise exception 'matte_shapes[%] has no "%": a shape has op, polygon, feather and frames', v_i, v_key;
        end if;
      end loop;
      if jsonb_typeof(v_shape -> 'op') is distinct from 'string' then
        raise exception 'matte_shapes[%].op has to be "cut" or "add"', v_i;
      end if;
      if (v_shape ->> 'op') not in ('cut', 'add') then
        raise exception 'matte_shapes[%].op has to be "cut" or "add"', v_i;
      end if;
      if jsonb_typeof(v_shape -> 'polygon') is distinct from 'array' then
        raise exception 'matte_shapes[%].polygon has to be a list of 3 to 64 points, each [x, y] in pixels of his take''s picture', v_i;
      end if;
      if jsonb_array_length(v_shape -> 'polygon') < 3 or jsonb_array_length(v_shape -> 'polygon') > 64 then
        raise exception 'matte_shapes[%].polygon has to be a list of 3 to 64 points, each [x, y] in pixels of his take''s picture', v_i;
      end if;
      for v_point in select value from jsonb_array_elements(v_shape -> 'polygon') loop
        if jsonb_typeof(v_point) is distinct from 'array' then
          raise exception 'matte_shapes[%].polygon has a point that is not two numbers, [x, y]', v_i;
        end if;
        if jsonb_array_length(v_point) <> 2 or jsonb_typeof(v_point -> 0) is distinct from 'number' or jsonb_typeof(v_point -> 1) is distinct from 'number' then
          raise exception 'matte_shapes[%].polygon has a point that is not two numbers, [x, y]', v_i;
        end if;
        if (v_point ->> 0)::numeric < -3840 or (v_point ->> 0)::numeric > 7680 or (v_point ->> 1)::numeric < -3840 or (v_point ->> 1)::numeric > 7680 then
          raise exception 'matte_shapes[%].polygon has a point further outside the picture than a take''s longest side: x and y run from -3840 to 7680', v_i;
        end if;
      end loop;
      if v_shape ? 'feather' and jsonb_typeof(v_shape -> 'feather') <> 'null' then
        if jsonb_typeof(v_shape -> 'feather') <> 'number' then
          raise exception 'matte_shapes[%].feather has to be a number from 0 to 8, or left out for 1', v_i;
        end if;
        if (v_shape ->> 'feather')::numeric < 0 or (v_shape ->> 'feather')::numeric > 8 then
          raise exception 'matte_shapes[%].feather has to be a number from 0 to 8, or left out for 1', v_i;
        end if;
      end if;
      if v_shape ? 'frames' and jsonb_typeof(v_shape -> 'frames') <> 'null' then
        if jsonb_typeof(v_shape -> 'frames') <> 'array' then
          raise exception 'matte_shapes[%].frames has to be [first, last], two guide frames counted from 1, or left out for the whole shot', v_i;
        end if;
        if jsonb_array_length(v_shape -> 'frames') <> 2 or jsonb_typeof(v_shape -> 'frames' -> 0) is distinct from 'number' or jsonb_typeof(v_shape -> 'frames' -> 1) is distinct from 'number' then
          raise exception 'matte_shapes[%].frames has to be [first, last], two guide frames counted from 1, or left out for the whole shot', v_i;
        end if;
        if (v_shape -> 'frames' ->> 0)::numeric <> trunc((v_shape -> 'frames' ->> 0)::numeric) or (v_shape -> 'frames' ->> 1)::numeric <> trunc((v_shape -> 'frames' ->> 1)::numeric)
           or (v_shape -> 'frames' ->> 0)::numeric < 1 or (v_shape -> 'frames' ->> 1)::numeric > 480 then
          raise exception 'matte_shapes[%].frames has to be [first, last], two guide frames counted from 1, or left out for the whole shot', v_i;
        end if;
        if (v_shape -> 'frames' ->> 0)::numeric > (v_shape -> 'frames' ->> 1)::numeric then
          raise exception 'matte_shapes[%].frames runs backwards: the first frame is after the last', v_i;
        end if;
        v_shape_last := greatest(coalesce(v_shape_last, 0), (v_shape -> 'frames' ->> 1)::numeric::integer);
      end if;
    end loop;
  end if;
  -- ---- end of matte_shapes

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

  -- ---- matte_shapes: a shape's last frame inside the guide's frames
  if v_shape_last is not null then
    if v_shape_last > coalesce((select case when jsonb_typeof(g.spec -> 'frames') = 'number' then (g.spec ->> 'frames')::numeric end from public.shot_guides g where g.id = p_guide_id and g.user_id = v_uid), 0) then
      raise exception 'a matte shape ends at guide frame % and the guide has fewer frames', v_shape_last;
    end if;
  end if;
  -- ---- end of matte_shapes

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
  'Queue the $0 mask-in of a shot guide''s one take card over a plate (a video asset of the guide''s project), for the owner''s Studio worker: his real take on one flat card rendered through the guide''s camera and laid over the plate frame by frame, a silent clip, five stills and a report with the proof. Options: frame_map (index or nearest, for a plate that is not 24 frames a second), take_frame_map (index, for a take that is not 24 frames a second), finish (edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor and matte_ceiling, which firm the soft edge of his whole matte on every frame only when asked: 0 and 1 leave it as it came; scene_gain_r, scene_gain_g and scene_gain_b, which bring the plate to his white in linear light only when asked: 1 leaves it; shadow and shadow_soft, which lay his shadow on the plate from the guide''s set and its plan''s own sun only when asked: shadow 0 lays none; sky_r, sky_g, sky_b, sky_amount and sky_reach, which bring the plate''s sky toward a given colour only when asked: a colour shift on the plate, found by the sky''s own colour, that draws no clouds, sky_amount 0 leaves the sky as it is), matte_shapes (at most 8 hand-given polygons in pixels of his take''s picture that cut from his matte or add to it, before the card pass, on the guide frames each names; not tracked, his take''s colour pixels not changed, a test until the owner judges it), note. Makes the mask_ins row and the job; the job carries the mask-in id, no path and no command. Returns the job id.';

notify pgrst, 'reload schema';
