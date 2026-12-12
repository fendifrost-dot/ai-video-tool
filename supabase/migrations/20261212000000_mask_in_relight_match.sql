-- Mask-in: relight his take to the scene's light, a contact shadow, the set's light record and "match to the
-- scene" (options.relight, options.finish.contact, built_sets.light_match, options.match), 11 Dec 2026.
-- Class C (rendering, storage, a new door). Apply in Lovable's SQL editor on the AVT project after the PR is
-- merged. Not with the Supabase CLI.
--
-- Why (Fendi, 11 Dec 2026): "check to see if you need to relight me and make sure shadows are correct", then "if
-- this is not a process inside AVT where color, shadow and light matching are calculated and can be automated
-- scene to scene we should build that skill in".
--
-- What a render can now ask for, each optional and off unless asked:
--   finish.contact   0 to 1 (0: off). On the PLATE only: a soft dark band directly under the lower outline of his
--                    matte, strongest at the outline. An outline rule: it does not know where the ground is.
--   relight          a record. His own pixels are multiplied, in linear light, by a smooth ratio (the scene's
--                    light over his room's light), before the card pass. Nothing of him is generated and nothing
--                    is drawn. It names two passes made from his take by a separate tool, by asset id
--                    (normal_asset_id, base_colour_asset_id), where their crop sits in his take (crop_x, crop_y)
--                    and his take's lens in pixels (take_focal_px). Optional: camera_frame (1), self_shade (1),
--                    head_box, and the look numbers ratio, face_level, saturation, bounce, rim, rim_px,
--                    sky_colour, sun_colour, bounce_colour (each colour red, green, blue). The sun's direction is
--                    never given: the worker works it out from the set plan's sun and the guide's camera.
--   match            true or false. Every look number the render does not give is taken from the set's light
--                    record: the scene gain, his shadow, the contact shadow, the scene's sky colour and reach,
--                    and the relight's look when the render names its passes. A number given on the render wins.
--                    Refused here when the guide's set has no light record.
--
-- The set's light record: one new nullable column, public.built_sets.light_match (jsonb), written only by the
-- door public.set_light_save below. It is NOT part of the set's plan: saving it does not change the plan, its
-- revision or a build. Its keys, all optional: ratio, face_level, saturation, bounce, rim, rim_px, sky_colour,
-- sun_colour, bounce_colour (the relight's look), sky_rgb (the scene's sky colour, sRGB 0 to 1, as it should
-- read in the FINISHED frame, after the scene gain: a matched render works its gain out for each plate from this
-- colour and the plate's own sky), sky_reach, scene_gain_r, scene_gain_g, scene_gain_b (used by a matched render
-- only when the plate has no sky to read), shadow, shadow_soft, contact, note. The same bounds as
-- workers/blender/maskIn.mjs maskInLightOf.
--
-- What changes in queue_mask_in: the function is the one in 20261211220000_mask_in_sky.sql with one more row in
-- the finish's bounds (contact), two more keys of the options (relight, match), the blocks between the "relight"
-- and "match" markers, and its sentences updated; the same signature, the same security definer and search_path,
-- the same grants. supabase/functions/_shared/maskInJob.test.ts reads this file and holds it to the worker's rules.
--
-- Going live (workers/blender/README.md, "Bringing relight and match live"): this migration alone is safe at any
-- time: it adds a column nothing reads yet and lets more keys through the door, and a mask-in that names none of
-- them is queued as before. The edge functions (edit-render-worker-api, avt-mcp) and the Studio worker change
-- together, in ONE window with no mask-in queued or running: a stored finish is handed to the worker with every
-- number filled in (nineteen, not eighteen), so in between an old worker refuses every mask-in the new edge
-- function hands it, and an old edge function refuses every report the new worker sends. Anything refused in
-- that window cost $0 and is queued again.
--
-- Rollback: run 20261211220000_mask_in_sky.sql again (it replaces queue_mask_in), then
--   drop function public.set_light_save(uuid, jsonb);
--   alter table public.built_sets drop column light_match;
-- Safe to run twice.

alter table public.built_sets add column if not exists light_match jsonb;

comment on column public.built_sets.light_match is
  'The scene''s light record, read by a mask-in that asks to match the scene (options.match). Not part of the plan. Written only by set_light_save. Keys, all optional: ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour, bounce_colour (a relight''s look; colours are red, green, blue), sky_rgb (the scene''s sky colour, sRGB 0 to 1, as it should read in the finished frame, after the scene gain: a matched render works its gain out for each plate from it), sky_reach, scene_gain_r, scene_gain_g, scene_gain_b (a matched render uses them only when the plate has no sky to read), shadow, shadow_soft, contact, note.';

-- Save, replace or clear (p_light null) a built set's light record. The owner's own set only. Returns what was stored.
create or replace function public.set_light_save(
  p_set_id uuid,
  p_light jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  v_value jsonb;
  v_item jsonb;
  v_kind text;
  v_low numeric;
  v_high numeric;
  v_light jsonb := p_light;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot save a set''s light record';
  end if;
  if p_set_id is null then
    raise exception 'the set is required';
  end if;
  if v_light is not null and jsonb_typeof(v_light) = 'null' then
    v_light := null;
  end if;
  if v_light is not null then
    if jsonb_typeof(v_light) <> 'object' then
      raise exception 'the light record has to be a JSON record, or null to clear it';
    end if;
    if octet_length(v_light::text) > 4000 then
      raise exception 'the light record is too large to store';
    end if;
    for v_key, v_value in select * from jsonb_each(v_light) loop
      v_kind := 'number';
      -- the same bounds as workers/blender/maskIn.mjs maskInLightOf
      case v_key
        when 'ratio' then v_low := 1; v_high := 40;
        when 'face_level' then v_low := 0.2; v_high := 2;
        when 'saturation' then v_low := 0; v_high := 2;
        when 'bounce' then v_low := 0; v_high := 1;
        when 'rim' then v_low := 0; v_high := 4;
        when 'rim_px' then v_low := 0.5; v_high := 40;
        when 'sky_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        when 'sun_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        when 'bounce_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        when 'sky_rgb' then v_kind := 'colour'; v_low := 0; v_high := 1;
        when 'sky_reach' then v_low := 8; v_high := 60;
        when 'scene_gain_r' then v_low := 0.2; v_high := 2;
        when 'scene_gain_g' then v_low := 0.2; v_high := 2;
        when 'scene_gain_b' then v_low := 0.2; v_high := 2;
        when 'shadow' then v_low := 0; v_high := 0.9;
        when 'shadow_soft' then v_low := 0; v_high := 12;
        when 'contact' then v_low := 0; v_high := 1;
        when 'note' then v_kind := 'note';
        else
          raise exception 'the light record has no "%": it has ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour, bounce_colour, sky_rgb, sky_reach, scene_gain_r, scene_gain_g, scene_gain_b, shadow, shadow_soft, contact and note', v_key;
      end case;
      -- a null is the field left out
      if jsonb_typeof(v_value) = 'null' then
        v_light := v_light - v_key;
        continue;
      end if;
      if v_kind = 'note' then
        if jsonb_typeof(v_value) <> 'string' then
          raise exception 'note has to be text of 400 characters or fewer';
        end if;
        if char_length(v_value #>> '{}') > 400 then
          raise exception 'note has to be text of 400 characters or fewer';
        end if;
      elsif v_kind = 'number' then
        -- two steps: SQL does not promise to read the left side of an "or" first, and text is not cast to a number
        if jsonb_typeof(v_value) <> 'number' then
          raise exception '% has to be a number from % to %', v_key, v_low, v_high;
        end if;
        if (v_value #>> '{}')::numeric < v_low or (v_value #>> '{}')::numeric > v_high then
          raise exception '% has to be a number from % to %', v_key, v_low, v_high;
        end if;
      else
        if jsonb_typeof(v_value) <> 'array' then
          raise exception '% has to be three numbers, red, green, blue, each from % to %', v_key, v_low, v_high;
        end if;
        if jsonb_array_length(v_value) <> 3 then
          raise exception '% has to be three numbers, red, green, blue, each from % to %', v_key, v_low, v_high;
        end if;
        for v_item in select * from jsonb_array_elements(v_value) loop
          if jsonb_typeof(v_item) <> 'number' then
            raise exception '% has to be three numbers, red, green, blue, each from % to %', v_key, v_low, v_high;
          end if;
          if (v_item #>> '{}')::numeric < v_low or (v_item #>> '{}')::numeric > v_high then
            raise exception '% has to be three numbers, red, green, blue, each from % to %', v_key, v_low, v_high;
          end if;
        end loop;
      end if;
    end loop;
  end if;

  update public.built_sets
     set light_match = v_light, updated_at = now()
   where id = p_set_id and user_id = v_uid;
  if not found then
    raise exception 'built set not found';
  end if;
  return v_light;
end $$;

revoke all on function public.set_light_save(uuid, jsonb) from public, anon;
grant execute on function public.set_light_save(uuid, jsonb) to authenticated;

comment on function public.set_light_save(uuid, jsonb) is
  'Save, replace or clear (null) the light record of the caller''s own built set (built_sets.light_match): the numbers a mask-in that asks to match the scene (options.match) takes when the render gives none. Unknown keys are refused and every number is held to its bounds. It does not change the set''s plan, its revision or a build. $0.';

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
  v_relight jsonb;
  v_kind text;
  v_item jsonb;
  v_match boolean := false;
  v_set_id text;
  v_light jsonb;
  v_frames numeric;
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
    if v_key not in ('frame_map', 'take_frame_map', 'finish', 'matte_shapes', 'relight', 'match', 'note') then
      raise exception 'the options have no "%": they are frame_map, take_frame_map, finish, matte_shapes, relight, match and note', v_key;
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
      -- contact lays a soft dark band on the PLATE directly under his lower outline (0: off).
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
        when 'contact' then v_low := 0; v_high := 1;
        else
          raise exception 'finish has no "%": it has edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor, matte_ceiling, scene_gain_r, scene_gain_g, scene_gain_b, shadow, shadow_soft, sky_r, sky_g, sky_b, sky_amount, sky_reach and contact', v_key;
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

  -- ---- relight: his take's light brought to the scene's on his own pixels, only when a render names its two passes.
  -- Held to the bounds workers/blender/maskIn.mjs maskInRelightOf holds it to. Two asset ids, the crop's corner and
  -- the take's lens are required; everything else is optional. No path and no link: the passes are named by id, and
  -- each is held below to a video asset of this user's in the guide's project.
  if v_options ? 'relight' and jsonb_typeof(v_options -> 'relight') <> 'null' then
    v_relight := v_options -> 'relight';
    if jsonb_typeof(v_relight) <> 'object' then
      raise exception 'relight has to be a record: normal_asset_id, base_colour_asset_id, crop_x, crop_y and take_focal_px, and what else it gives';
    end if;
    for v_key, v_value in select * from jsonb_each(v_relight) loop
      v_kind := 'number';
      case v_key
        when 'normal_asset_id' then v_kind := 'id';
        when 'base_colour_asset_id' then v_kind := 'id';
        when 'crop_x' then v_kind := 'whole'; v_low := 0; v_high := 7680;
        when 'crop_y' then v_kind := 'whole'; v_low := 0; v_high := 7680;
        when 'take_focal_px' then v_low := 100; v_high := 200000;
        when 'camera_frame' then v_kind := 'whole'; v_low := 1; v_high := 480;
        when 'self_shade' then v_low := 0; v_high := 1;
        when 'head_box' then v_kind := 'box'; v_low := 0; v_high := 7680;
        when 'ratio' then v_low := 1; v_high := 40;
        when 'face_level' then v_low := 0.2; v_high := 2;
        when 'saturation' then v_low := 0; v_high := 2;
        when 'bounce' then v_low := 0; v_high := 1;
        when 'rim' then v_low := 0; v_high := 4;
        when 'rim_px' then v_low := 0.5; v_high := 40;
        when 'sky_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        when 'sun_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        when 'bounce_colour' then v_kind := 'colour'; v_low := 0.2; v_high := 2;
        else
          raise exception 'relight has no "%": it has normal_asset_id, base_colour_asset_id, crop_x, crop_y, take_focal_px, camera_frame, self_shade, head_box, ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour and bounce_colour', v_key;
      end case;
      -- a null on an optional field is the field left out
      if jsonb_typeof(v_value) = 'null' and v_key not in ('normal_asset_id', 'base_colour_asset_id', 'crop_x', 'crop_y', 'take_focal_px') then
        continue;
      end if;
      if v_kind = 'id' then
        if jsonb_typeof(v_value) <> 'string' then
          raise exception 'relight.% has to be the id of a video asset of this project', v_key;
        end if;
        if (v_value #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'relight.% has to be the id of a video asset of this project', v_key;
        end if;
      elsif v_kind in ('number', 'whole') then
        if jsonb_typeof(v_value) <> 'number' then
          raise exception 'relight.% has to be a number from % to %', v_key, v_low, v_high;
        end if;
        if (v_value #>> '{}')::numeric < v_low or (v_value #>> '{}')::numeric > v_high then
          raise exception 'relight.% has to be a number from % to %', v_key, v_low, v_high;
        end if;
        if v_kind = 'whole' and (v_value #>> '{}')::numeric <> trunc((v_value #>> '{}')::numeric) then
          raise exception 'relight.% has to be a whole number from % to %', v_key, v_low, v_high;
        end if;
      else
        -- a colour is three numbers (red, green, blue); a head box is four whole pixels (x0, y0, x1, y1)
        if jsonb_typeof(v_value) <> 'array' then
          raise exception 'relight.% has to be a list of % numbers', v_key, (case when v_kind = 'box' then 4 else 3 end);
        end if;
        if jsonb_array_length(v_value) <> (case when v_kind = 'box' then 4 else 3 end) then
          raise exception 'relight.% has to be a list of % numbers', v_key, (case when v_kind = 'box' then 4 else 3 end);
        end if;
        for v_item in select * from jsonb_array_elements(v_value) loop
          if jsonb_typeof(v_item) <> 'number' then
            raise exception 'relight.% has to hold numbers from % to %', v_key, v_low, v_high;
          end if;
          if (v_item #>> '{}')::numeric < v_low or (v_item #>> '{}')::numeric > v_high then
            raise exception 'relight.% has to hold numbers from % to %', v_key, v_low, v_high;
          end if;
          if v_kind = 'box' and (v_item #>> '{}')::numeric <> trunc((v_item #>> '{}')::numeric) then
            raise exception 'relight.head_box has to be x0, y0, x1, y1 in whole pixels of his take''s picture';
          end if;
        end loop;
        if v_kind = 'box' then
          if (v_value ->> 2)::numeric <= (v_value ->> 0)::numeric or (v_value ->> 3)::numeric <= (v_value ->> 1)::numeric then
            raise exception 'relight.head_box has to be x0, y0, x1, y1 with x1 past x0 and y1 past y0';
          end if;
        end if;
      end if;
    end loop;
    if not (v_relight ? 'normal_asset_id' and v_relight ? 'base_colour_asset_id' and v_relight ? 'crop_x' and v_relight ? 'crop_y' and v_relight ? 'take_focal_px') then
      raise exception 'relight needs normal_asset_id, base_colour_asset_id, crop_x, crop_y and take_focal_px';
    end if;
    if lower(v_relight ->> 'normal_asset_id') = lower(v_relight ->> 'base_colour_asset_id') then
      raise exception 'relight names one asset as both passes: the normal pass and the base colour pass are two files';
    end if;
  end if;
  -- ---- end of relight

  -- ---- match: true or false. The set's light record is looked for below, once the guide is read.
  if v_options ? 'match' and jsonb_typeof(v_options -> 'match') <> 'null' then
    if jsonb_typeof(v_options -> 'match') <> 'boolean' then
      raise exception 'match has to be true or false: whether every look number the render does not give is taken from the set''s light record';
    end if;
    v_match := (v_options ->> 'match')::boolean;
  end if;
  -- ---- end of match

  -- two calls at the same moment are answered one after the other, so the second one finds the first one's job
  perform pg_advisory_xact_lock(hashtextextended('queue_mask_in:' || p_guide_id::text, 0));

  -- ---- the guide: this user's, with a shot that is still there, and exactly one take card
  select g.project_id, g.shot_id, g.spec_revision, g.spec -> 'people', g.spec -> 'set' ->> 'id',
         case when jsonb_typeof(g.spec -> 'frames') = 'number' then (g.spec ->> 'frames')::numeric end
    into v_project, v_shot, v_revision, v_people, v_set_id, v_frames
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

  -- ---- relight: its two passes are video assets of this user's, in the guide's project, and its camera frame is
  -- one of the guide's frames
  if v_relight is not null then
    foreach v_key in array array['normal_asset_id', 'base_colour_asset_id'] loop
      select a.asset_type into v_plate_type
      from public.project_assets a
      where a.id = (v_relight ->> v_key)::uuid and a.user_id = v_uid and a.project_id = v_project;
      if not found then
        raise exception 'relight.% was not found in this project: a relight pass is the id of a video asset of the guide''s project', v_key;
      end if;
      if v_plate_type is null or v_plate_type not in ('reference_video', 'edited_clip', 'generated_clip') then
        raise exception 'relight.% has to be a video asset of this project; this asset is %', v_key, coalesce(v_plate_type, 'of no type');
      end if;
    end loop;
    if jsonb_typeof(v_relight -> 'camera_frame') = 'number' then
      if (v_relight ->> 'camera_frame')::numeric > coalesce(v_frames, 0) then
        raise exception 'relight.camera_frame is guide frame % and the guide has fewer frames', v_relight ->> 'camera_frame';
      end if;
    end if;
  end if;
  -- ---- end of relight

  -- ---- match: the guide's built set has to have a light record (public.set_light_save writes it)
  if v_match then
    if v_set_id is null or v_set_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'this render asks to match the scene (options.match) and its guide names no built set. The scene''s light record is kept on the guide''s set.';
    end if;
    select s.light_match into v_light
    from public.built_sets s
    where s.id = v_set_id::uuid and s.user_id = v_uid and s.project_id = v_project;
    if not found then
      raise exception 'this render asks to match the scene (options.match) and the built set its guide names was not found in this project';
    end if;
    if v_light is null or jsonb_typeof(v_light) <> 'object' then
      raise exception 'this render asks to match the scene (options.match) and the guide''s set has no light record. Save one with set_light_save (the scene''s sky colour, his shadow, the relight''s look), or queue it without match.';
    end if;
  end if;
  -- ---- end of match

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
  'Queue the $0 mask-in of a shot guide''s one take card over a plate (a video asset of the guide''s project), for the owner''s Studio worker: his real take on one flat card rendered through the guide''s camera and laid over the plate frame by frame, a silent clip, five stills and a report with the proof. Options: frame_map (index or nearest, for a plate that is not 24 frames a second), take_frame_map (index, for a take that is not 24 frames a second), finish (edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor and matte_ceiling, which firm the soft edge of his whole matte on every frame only when asked: 0 and 1 leave it as it came; scene_gain_r, scene_gain_g and scene_gain_b, which bring the plate to his white in linear light only when asked: 1 leaves it; shadow and shadow_soft, which lay his shadow on the plate from the guide''s set and its plan''s own sun only when asked: shadow 0 lays none; sky_r, sky_g, sky_b, sky_amount and sky_reach, which bring the plate''s sky toward a given colour only when asked: a colour shift on the plate, found by the sky''s own colour, that draws no clouds, sky_amount 0 leaves the sky as it is), matte_shapes (at most 8 hand-given polygons in pixels of his take''s picture that cut from his matte or add to it, before the card pass, on the guide frames each names; not tracked, his take''s colour pixels not changed, a test until the owner judges it), note. Makes the mask_ins row and the job; the job carries the mask-in id, no path and no command. Returns the job id. Only when a render asks: options.finish.contact lays a soft dark band on the plate directly under his lower outline (an outline rule); options.relight names two passes made from his take by a separate tool (a normal pass and a base colour pass, video assets of the project) and his own pixels are multiplied by a smooth light ratio measured from his take and the scene''s sun, before the card pass (nothing of him is generated and nothing is drawn); options.match takes every look number the render does not give from the set''s light record (built_sets.light_match, written by set_light_save) and is refused when the set has none. Each is a test until the owner judges it.';

notify pgrst, 'reload schema';
