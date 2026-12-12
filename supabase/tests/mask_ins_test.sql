-- Holds 20261211000000_mask_ins.sql and the door as 20261211120000_mask_in_matte_edge.sql,
-- 20261211180000_mask_in_shadow.sql, 20261211200000_mask_in_matte_shapes.sql, 20261211220000_mask_in_sky.sql, 20261212000000_mask_in_relight_match.sql and then 20261212120000_mask_in_shadow_base.sql replaced it. Runs with every migration applied (scripts/db/throwaway.sh).
-- NOT YET RUN (10 Dec 2026): written on a machine with no Postgres. The first run on a throwaway may need a fix here.
-- A mask-in is queued only through queue_mask_in, by the guide's owner, for a guide with exactly one take card and
-- a plate that is a video asset of theirs in the guide's project, with options inside their bounds. The same
-- mask-in asked for twice is one job. Another account cannot read, queue or delete the owner's. A client cannot
-- write the row.
\set ON_ERROR_STOP on
begin;

-- Supabase has this column and grants these to authenticated; this throwaway does not.
alter table auth.users add column if not exists is_anonymous boolean not null default false;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000b2');
insert into auth.users (id, is_anonymous) values ('00000000-0000-0000-0000-0000000000c3', true);

insert into public.video_projects (id, user_id, title)
values ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'Meditate'),
       ('10000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', 'Another video'),
       ('10000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', 'Theirs'),
       ('10000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', 'Guest');

insert into public.shots (id, user_id, project_id, shot_number, timestamp_start, timestamp_end, spec_key)
values ('30000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 1, 0, 5.458, 'c001'),
       ('30000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 1, 0, 4, 'c001'),
       ('30000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', 1, 0, 4, 'c001');

insert into public.built_sets (id, user_id, project_id, name, plan, plan_revision)
values ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Palace', '{"version":1}'::jsonb, 3),
       ('20000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 'Theirs', '{"version":1}'::jsonb, 1),
       ('20000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', 'Guest', '{"version":1}'::jsonb, 1);

-- guides, written as the table's owner: one with one take card, one with none, one with two; one of another
-- account's and one of an anonymous session's
create function pg_temp.people(p_cards int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', 'him' || n, 'kind', 'take_card')), '[]'::jsonb) || '[{"name":"guard","kind":"stand_in"}]'::jsonb
  from generate_series(1, p_cards) n;
$$;
insert into public.shot_guides (id, user_id, project_id, shot_id, set_id, name, spec, spec_revision)
values ('40000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'B1 push in', jsonb_build_object('version', 1, 'frames', 6, 'people', pg_temp.people(1)), 4),
       ('40000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'no card', jsonb_build_object('version', 1, 'people', pg_temp.people(0)), 1),
       ('40000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'two cards', jsonb_build_object('version', 1, 'people', pg_temp.people(2)), 1),
       ('40000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'no people', jsonb_build_object('version', 1), 1),
       ('40000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', '30000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-0000000000b2', 'theirs', jsonb_build_object('version', 1, 'people', pg_temp.people(1)), 1),
       ('40000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', '30000000-0000-0000-0000-0000000000c3', '20000000-0000-0000-0000-0000000000c3', 'guest', jsonb_build_object('version', 1, 'people', pg_temp.people(1)), 1);

-- assets: the owner's plate, a still of the owner's, a clip in the owner's OTHER project, and another account's clip
insert into public.project_assets (id, user_id, project_id, asset_type, file_url)
values ('50000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'generated_clip', '00000000-0000-0000-0000-0000000000a1/10000000-0000-0000-0000-0000000000a1/generated/plate.mp4'),
       ('50000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'reference_image', '00000000-0000-0000-0000-0000000000a1/10000000-0000-0000-0000-0000000000a1/stills/plate.png'),
       ('50000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2', 'generated_clip', '00000000-0000-0000-0000-0000000000a1/10000000-0000-0000-0000-0000000000a2/generated/plate.mp4'),
       ('50000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'generated_clip', '00000000-0000-0000-0000-0000000000a1/10000000-0000-0000-0000-0000000000a1/generated/plate2.mp4'),
       ('50000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 'generated_clip', '00000000-0000-0000-0000-0000000000b2/10000000-0000-0000-0000-0000000000b2/generated/plate.mp4'),
       ('50000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', 'generated_clip', '00000000-0000-0000-0000-0000000000c3/10000000-0000-0000-0000-0000000000c3/generated/plate.mp4');

create temporary table seen (k text primary key, v uuid) on commit drop;
grant all on table seen to authenticated;

-- one call that has to be refused with a sentence holding `p_like`
create function pg_temp.refused(p_what text, p_like text, p_guide uuid, p_plate uuid, p_options jsonb) returns void language plpgsql as $$
begin
  begin
    perform public.queue_mask_in(p_guide, p_plate, p_options);
  exception when others then
    if sqlerrm not like '%' || p_like || '%' then raise exception '%: refused with other words: %', p_what, sqlerrm; end if;
    return;
  end;
  raise exception '%', p_what;
end $$;
grant execute on function pg_temp.refused(text, text, uuid, uuid, jsonb) to authenticated;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

-- the owner queues a mask-in: one row and one job, each naming the other; asked for again, it is the same job
do $$
declare
  v_job uuid;
  v_same uuid;
  v_other uuid;
  r record;
begin
  v_job := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', null);
  insert into seen values ('job', v_job);
  v_same := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{}'::jsonb);
  if v_same <> v_job then raise exception 'the same mask-in asked for twice made two jobs'; end if;
  select * into r from public.mask_ins where job_id = v_job;
  if not found then raise exception 'the owner cannot read their own mask-in'; end if;
  insert into seen values ('mask', r.id);
  if r.status <> 'queued' or r.spec_revision <> 4 or r.shot_id <> '30000000-0000-0000-0000-0000000000a1'
     or r.plate_asset_id <> '50000000-0000-0000-0000-0000000000a1' or r.options <> '{}'::jsonb or r.clip_path is not null or r.report is not null then
    raise exception 'the row is not a queued mask-in of this guide at revision 4 over this plate: %', row_to_json(r);
  end if;
  -- other options, or another plate, is another mask-in
  v_other := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
    '{"frame_map": "nearest", "finish": {"edge_colour": 3, "edge_tween": 6, "wrap": 0.15, "grain": 0, "grain_size": 0.9, "vignette": 0}, "note": "draft 2"}'::jsonb);
  if v_other = v_job then raise exception 'a mask-in with other options was answered with the first one''s job'; end if;
  v_other := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a4', '{}'::jsonb);
  if v_other = v_job then raise exception 'a mask-in over another plate was answered with the first one''s job'; end if;
  -- a mask-in that firms the soft edge of his matte is taken, and is another mask-in than the plain one
  v_other := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
    '{"finish": {"matte_floor": 0.15, "matte_ceiling": 0.6, "edge_colour": 0, "wrap": 0}}'::jsonb);
  if v_other = v_job then raise exception 'a mask-in with a firmed matte was answered with the plain one''s job'; end if;
  -- a mask-in that brings the plate to his white and lays his shadow is taken, and is another mask-in again
  v_other := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
    '{"finish": {"scene_gain_r": 0.701, "scene_gain_g": 0.724, "scene_gain_b": 0.679, "shadow": 0.72, "shadow_soft": 4}}'::jsonb);
  if v_other = v_job then raise exception 'a mask-in with a gain and a shadow was answered with the plain one''s job'; end if;
end $$;

-- what the door refuses: a guide with no take card or two, a plate that is not this project's video, options out of bounds
select pg_temp.refused('a mask-in was queued on a guide with no take card', 'this guide has 0', '40000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a1', '{}');
select pg_temp.refused('a mask-in was queued on a guide with two take cards', 'this guide has 2', '40000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a1', '{}');
select pg_temp.refused('a mask-in was queued on a guide with no people', 'this guide has 0', '40000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000a1', '{}');
select pg_temp.refused('a still was taken as a plate', 'has to be a video asset', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2', '{}');
select pg_temp.refused('a clip of another project was taken as a plate', 'plate not found in this project', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a3', '{}');
select pg_temp.refused('another account''s clip was taken as a plate', 'plate not found in this project', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b2', '{}');
select pg_temp.refused('a mask-in was queued with no plate', 'the plate is required', '40000000-0000-0000-0000-0000000000a1', null, '{}');
select pg_temp.refused('a mask-in was queued with no guide', 'the guide is required', null, '50000000-0000-0000-0000-0000000000a1', '{}');
select pg_temp.refused('options that are a list were stored', 'JSON record', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '[]');
select pg_temp.refused('an option nobody knows was stored', 'the options have no "command"', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"command": "rm"}');
select pg_temp.refused('a frame_map nobody knows was stored', 'frame_map has to be', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"frame_map": "stretch"}');
select pg_temp.refused('a wrap past the approved limit was stored', 'finish.wrap has to be a number from 0 to 0.15', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"wrap": 0.5}}');
select pg_temp.refused('a choke of the matte was stored', 'finish has no "choke"', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"choke": 0.15}}');
select pg_temp.refused('a finish number that is text was stored', 'finish.grain has to be a number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"grain": "1.7"}}');
-- the two numbers that firm the soft edge of his matte are held to their bounds (20261211120000_mask_in_matte_edge.sql)
select pg_temp.refused('a matte floor past its bound was stored', 'finish.matte_floor has to be a number from 0 to 0.4', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"matte_floor": 0.5}}');
select pg_temp.refused('a matte ceiling under its bound was stored', 'finish.matte_ceiling has to be a number from 0.5 to 1', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"matte_ceiling": 0.4}}');
select pg_temp.refused('a matte floor that is text was stored', 'finish.matte_floor has to be a number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"matte_floor": "0.15"}}');
-- the five plate numbers are held to their bounds (20261211180000_mask_in_shadow.sql)
select pg_temp.refused('a scene gain under its bound was stored', 'finish.scene_gain_r has to be a number from 0.2 to 2', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"scene_gain_r": 0.1}}');
select pg_temp.refused('a scene gain past its bound was stored', 'finish.scene_gain_b has to be a number from 0.2 to 2', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"scene_gain_b": 2.5}}');
select pg_temp.refused('a shadow past its bound was stored', 'finish.shadow has to be a number from 0 to 0.9', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow": 0.95}}');
select pg_temp.refused('a sun wider than its bound was stored', 'finish.shadow_soft has to be a number from 0 to 12', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow_soft": 13}}');
select pg_temp.refused('a shadow that is text was stored', 'finish.shadow has to be a number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow": "0.72"}}');
-- the plate's sky to a colour (20261211220000_mask_in_sky.sql): five numbers in their bounds, a colour as all three or none, no amount without a colour.
-- Refusals only: these rows were added on a machine with no Postgres, and a refusal stores nothing, so the counts below stand.
select pg_temp.refused('a sky colour past its bound was stored', 'finish.sky_r has to be a number from 0 to 1', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_r": 1.2, "sky_g": 0.5, "sky_b": 0.5}}');
select pg_temp.refused('a sky amount past its bound was stored', 'finish.sky_amount has to be a number from 0 to 1', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_r": 0.7, "sky_g": 0.8, "sky_b": 0.8, "sky_amount": 1.5}}');
select pg_temp.refused('a sky reach under its bound was stored', 'finish.sky_reach has to be a number from 8 to 60', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_reach": 4}}');
select pg_temp.refused('a sky colour that is text was stored', 'finish.sky_b has to be a number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_r": 0.7, "sky_g": 0.8, "sky_b": "0.8"}}');
select pg_temp.refused('a sky colour of two numbers was stored', 'sky_r, sky_g and sky_b are one colour', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_r": 0.7, "sky_g": 0.8}}');
select pg_temp.refused('a sky amount with no colour was stored', 'finish.sky_amount is given and no sky colour is', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"sky_amount": 0.5}}');
-- the contact shadow, the relight and the match to the scene (20261212000000_mask_in_relight_match.sql).
-- Refusals only: these rows were added on a machine with no Postgres, and a refusal stores nothing, so the counts below stand.
select pg_temp.refused('a contact shadow past its bound was stored', 'finish.contact has to be a number from 0 to 1', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"contact": 1.2}}');
select pg_temp.refused('a relight that is not a record was stored', 'relight has to be a record', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": "on"}');
select pg_temp.refused('a relight with an unknown field was stored', 'relight has no "sun"', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"sun": [0, 1, 0]}}');
select pg_temp.refused('a relight with no passes was stored', 'relight needs normal_asset_id, base_colour_asset_id, crop_x, crop_y and take_focal_px', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"crop_x": 0, "crop_y": 0, "take_focal_px": 3000}}');
select pg_temp.refused('a relight pass that is not an id was stored', 'relight.normal_asset_id has to be the id of a video asset', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "a/path.mp4", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000a1", "crop_x": 0, "crop_y": 0, "take_focal_px": 3000}}');
select pg_temp.refused('a relight with one asset as both passes was stored', 'relight names one asset as both passes', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "50000000-0000-0000-0000-0000000000a1", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000a1", "crop_x": 0, "crop_y": 0, "take_focal_px": 3000}}');
select pg_temp.refused('a relight crop that is not whole was stored', 'relight.crop_x has to be a whole number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "50000000-0000-0000-0000-0000000000a1", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000a4", "crop_x": 1.5, "crop_y": 0, "take_focal_px": 3000}}');
select pg_temp.refused('a relight ratio past its bound was stored', 'relight.ratio has to be a number from 1 to 40', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "50000000-0000-0000-0000-0000000000a1", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000a4", "crop_x": 0, "crop_y": 0, "take_focal_px": 3000, "ratio": 50}}');
select pg_temp.refused('a relight colour of two numbers was stored', 'relight.sky_colour has to be a list of 3 numbers', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "50000000-0000-0000-0000-0000000000a1", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000a4", "crop_x": 0, "crop_y": 0, "take_focal_px": 3000, "sky_colour": [1, 1]}}');
select pg_temp.refused('a relight pass of another project was stored', 'relight.base_colour_asset_id was not found in this project', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"relight": {"normal_asset_id": "50000000-0000-0000-0000-0000000000a1", "base_colour_asset_id": "50000000-0000-0000-0000-0000000000ff", "crop_x": 0, "crop_y": 0, "take_focal_px": 3000}}');
select pg_temp.refused('a match that is not true or false was stored', 'match has to be true or false', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"match": "yes"}');
select pg_temp.refused('a match on a set with no light record was stored', 'asks to match the scene', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"match": true}');
-- his shadow carried up to his base (20261212120000_mask_in_shadow_base.sql): one number of the finish in its bounds.
-- Refusals only, NOT YET RUN (12 Dec 2026): these rows were added on a machine with no Postgres, and a refusal stores nothing, so the counts below stand.
select pg_temp.refused('a shadow_base past its bound was stored', 'finish.shadow_base has to be a number from 0 to 0.25', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow": 0.5, "shadow_base": 0.3}}');
select pg_temp.refused('a shadow_base under 0 was stored', 'finish.shadow_base has to be a number from 0 to 0.25', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow": 0.5, "shadow_base": -0.01}}');
select pg_temp.refused('a shadow_base that is text was stored', 'finish.shadow_base has to be a number', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"finish": {"shadow": 0.5, "shadow_base": "0.1"}}');
-- hand-given shapes on his matte (20261211200000_mask_in_matte_shapes.sql): every field held, in words
select pg_temp.refused('shapes that are not a list were stored', 'matte_shapes has to be a list of shapes', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": {"op": "cut"}}');
select pg_temp.refused('nine shapes were stored', 'matte_shapes holds 9 shapes; 8 is the most', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
  ('{"matte_shapes": [' || array_to_string(array_fill('{"op": "cut", "polygon": [[0, 0], [10, 0], [10, 10]]}'::text, array[9]), ', ') || ']}')::jsonb);
select pg_temp.refused('a shape with an unknown field was stored', 'matte_shapes[0] has no "track"', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [10, 0], [10, 10]], "track": true}]}');
select pg_temp.refused('a shape with an unknown op was stored', 'matte_shapes[0].op has to be "cut" or "add"', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "erase", "polygon": [[0, 0], [10, 0], [10, 10]]}]}');
select pg_temp.refused('a shape of two points was stored', 'matte_shapes[0].polygon has to be a list of 3 to 64 points', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [10, 0]]}]}');
select pg_temp.refused('a shape with a point that is text was stored', 'matte_shapes[0].polygon has a point that is not two numbers', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], ["10", 0], [10, 10]]}]}');
select pg_temp.refused('a shape with a point far outside the picture was stored', 'matte_shapes[0].polygon has a point further outside the picture', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [8000, 0], [10, 10]]}]}');
select pg_temp.refused('a feather past its bound was stored', 'matte_shapes[0].feather has to be a number from 0 to 8', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [10, 0], [10, 10]], "feather": 9}]}');
select pg_temp.refused('frames that run backwards were stored', 'matte_shapes[0].frames runs backwards', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [10, 0], [10, 10]], "frames": [4, 2]}]}');
select pg_temp.refused('frames from 0 were stored', 'matte_shapes[0].frames has to be [first, last]', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "cut", "polygon": [[0, 0], [10, 0], [10, 10]], "frames": [0, 2]}]}');
select pg_temp.refused('frames past the guide were stored', 'a matte shape ends at guide frame 7 and the guide has fewer frames', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"matte_shapes": [{"op": "add", "polygon": [[0, 0], [10, 0], [10, 10]], "frames": [2, 7]}]}');
do $$
declare
  v_one uuid;
  v_two uuid;
begin
  -- shapes inside their bounds are taken, and the same shapes asked twice are one job
  v_one := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
    '{"matte_shapes": [{"op": "cut", "polygon": [[-40, 900], [1120, 900], [1120, 1960]], "feather": 2}, {"op": "add", "polygon": [[10, 10], [40, 10], [40, 40], [10, 40]], "feather": 0, "frames": [2, 6]}]}'::jsonb);
  v_two := public.queue_mask_in('40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
    '{"matte_shapes": [{"op": "cut", "polygon": [[-40, 900], [1120, 900], [1120, 1960]], "feather": 2}, {"op": "add", "polygon": [[10, 10], [40, 10], [40, 40], [10, 40]], "feather": 0, "frames": [2, 6]}]}'::jsonb);
  if v_one <> v_two then raise exception 'the same shapes asked for twice made two jobs'; end if;
  if v_one = (select v from seen where k = 'job') then raise exception 'a mask-in with shapes was answered with the plain one''s job'; end if;
end $$;
select pg_temp.refused('a take_frame_map nobody knows was stored', 'take_frame_map has to be', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"take_frame_map": "nearest"}');
select pg_temp.refused('a note that is not text was stored', 'the note has to be text', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{"note": 5}');

-- a client cannot write the row past the door
do $$
begin
  insert into public.mask_ins (user_id, project_id, guide_id, spec_revision, shot_id, plate_asset_id)
  values ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', 4, '30000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1');
  raise exception 'a client inserted a mask-in directly';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.mask_ins set status = 'complete', clip_path = 'x/y/mask_in.mp4', report = '{"proof": {"levels": 0}}'::jsonb where id = (select v from seen where k = 'mask');
  raise exception 'a client wrote a result onto its own mask-in';
exception when insufficient_privilege then null;
end $$;

-- another account: sees nothing, queues nothing on the owner's guide or with the owner's plate, deletes nothing
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000b2';
do $$
declare
  n int;
begin
  select count(*) into n from public.mask_ins;
  if n <> 0 then raise exception 'another account read % of the owner''s mask-ins', n; end if;
  delete from public.mask_ins where id = (select v from seen where k = 'mask');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another account deleted the owner''s mask-in'; end if;
end $$;
select pg_temp.refused('another account queued a mask-in on the owner''s guide', 'shot guide not found', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b2', '{}');
select pg_temp.refused('another account used the owner''s plate on its own guide', 'plate not found in this project', '40000000-0000-0000-0000-0000000000b2', '50000000-0000-0000-0000-0000000000a1', '{}');

-- an anonymous session owns a project, a guide and a clip and still cannot queue a mask-in
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.refused('an anonymous session queued a mask-in', 'anonymous session', '40000000-0000-0000-0000-0000000000c3', '50000000-0000-0000-0000-0000000000c3', '{}');

-- with nobody signed in, nothing is queued
set local "request.jwt.claim.sub" = '';
select pg_temp.refused('a mask-in was queued with nobody signed in', 'not signed in', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', '{}');

-- the owner deletes their own; the plate deleted leaves the record
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';
do $$
declare
  n int;
begin
  delete from public.mask_ins where id = (select v from seen where k = 'mask');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'the owner could not delete their own mask-in'; end if;
end $$;

reset role;
do $$
declare
  r record;
begin
  select user_id, job_kind, kind, status, settings, cost_usd into r from public.edit_renders where id = (select v from seen where k = 'job');
  if not found then raise exception 'the job row is missing'; end if;
  if r.user_id <> '00000000-0000-0000-0000-0000000000a1' or r.job_kind <> 'blender' or r.status <> 'queued' or r.cost_usd <> 0 then
    raise exception 'the job is not the owner''s queued $0 Blender job';
  end if;
  if r.settings ->> 'method_id' <> 'mask-in' or (r.settings ->> 'mask_in_id')::uuid <> (select v from seen where k = 'mask')
     or (r.settings ->> 'guide_id')::uuid <> '40000000-0000-0000-0000-0000000000a1' or (r.settings ->> 'spec_revision')::int <> 4
     or (r.settings ->> 'shot_id')::uuid <> '30000000-0000-0000-0000-0000000000a1' or (r.settings ->> 'plate_asset_id')::uuid <> '50000000-0000-0000-0000-0000000000a1' then
    raise exception 'the job does not carry the mask-in, the guide, its revision, the shot and the plate: %', r.settings;
  end if;
  if r.settings ? 'spec' or r.settings ? 'options' or r.settings ? 'command' then raise exception 'the job carries a spec, options or a command of its own'; end if;
  if (select count(*) from public.edit_renders where settings ->> 'method_id' = 'mask-in') <> 6 then raise exception 'expected six mask-in jobs in all'; end if;
  if (select count(*) from public.mask_ins) <> 5 then raise exception 'expected five mask-ins left'; end if;
  -- a plate that is deleted leaves the record of what was made from it
  delete from public.project_assets where id = '50000000-0000-0000-0000-0000000000a4';
  if (select count(*) from public.mask_ins where plate_asset_id is null) <> 1 then raise exception 'deleting a plate did not leave its mask-in with no plate'; end if;
  -- a guide that is deleted takes its mask-ins with it
  delete from public.shot_guides where id = '40000000-0000-0000-0000-0000000000a1';
  if (select count(*) from public.mask_ins) <> 0 then raise exception 'deleting a guide left its mask-ins'; end if;
end $$;

-- The set's light record (set_light_save, 20261212000000_mask_in_relight_match.sql). NOT YET RUN (11 Dec 2026): written
-- on a machine with no Postgres, like the rest of this file. The owner saves it and reads it back; a field given as
-- null is left out; an unknown key and a number outside its bounds are refused in words and leave the record as it
-- was; null clears it. Another account, an anonymous session and nobody signed in save nothing.
create function pg_temp.light_refused(p_what text, p_like text, p_set uuid, p_light jsonb) returns void language plpgsql as $$
begin
  begin
    perform public.set_light_save(p_set, p_light);
  exception when others then
    if sqlerrm not like '%' || p_like || '%' then raise exception '%: refused with other words: %', p_what, sqlerrm; end if;
    return;
  end;
  raise exception '%', p_what;
end $$;
grant execute on function pg_temp.light_refused(text, text, uuid, jsonb) to authenticated;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';
do $$
declare
  v_saved jsonb;
  v_read jsonb;
  v_want jsonb := '{"ratio": 6.7, "face_level": 0.85, "sky_rgb": [0.748, 0.782, 0.821], "sky_reach": 26, "shadow": 0.6, "contact": 0.35, "note": "read off one plate"}'::jsonb;
begin
  -- the owner saves and reads back; a field given as null is left out of what is stored
  v_saved := public.set_light_save('20000000-0000-0000-0000-0000000000a1', v_want || '{"shadow_soft": null}'::jsonb);
  if v_saved <> v_want then raise exception 'the owner''s light record came back other than it was given: %', v_saved; end if;
  select light_match into v_read from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1';
  if v_read is distinct from v_want then raise exception 'the owner could not read back the light record they saved: %', v_read; end if;
end $$;
-- an unknown key, a number outside its bounds, a number given as text, a colour that is not three numbers, a colour
-- outside its bounds, a note that is too long and a record that is not a record: each refused in words
select pg_temp.light_refused('a light record with an unknown key was saved', 'the light record has no "sun_elevation"', '20000000-0000-0000-0000-0000000000a1', '{"ratio": 6.7, "sun_elevation": 45}');
select pg_temp.light_refused('a shadow over its bound was saved', 'shadow has to be a number from 0 to 0.9', '20000000-0000-0000-0000-0000000000a1', '{"shadow": 0.95}');
select pg_temp.light_refused('a ratio under its bound was saved', 'ratio has to be a number from 1 to 40', '20000000-0000-0000-0000-0000000000a1', '{"ratio": 0.5}');
select pg_temp.light_refused('a number given as text was saved', 'contact has to be a number from 0 to 1', '20000000-0000-0000-0000-0000000000a1', '{"contact": "0.3"}');
select pg_temp.light_refused('a sky colour of two numbers was saved', 'sky_rgb has to be three numbers', '20000000-0000-0000-0000-0000000000a1', '{"sky_rgb": [0.7, 0.8]}');
select pg_temp.light_refused('a sky colour over its bound was saved', 'sky_rgb has to be three numbers', '20000000-0000-0000-0000-0000000000a1', '{"sky_rgb": [0.7, 0.8, 1.2]}');
select pg_temp.light_refused('a note of 401 characters was saved', 'note has to be text of 400 characters or fewer', '20000000-0000-0000-0000-0000000000a1', jsonb_build_object('note', repeat('n', 401)));
select pg_temp.light_refused('a light record that is a list was saved', 'has to be a JSON record, or null to clear it', '20000000-0000-0000-0000-0000000000a1', '[1, 2, 3]');
select pg_temp.light_refused('a light record was saved on a set that does not exist', 'built set not found', '20000000-0000-0000-0000-0000000000ff', '{"shadow": 0.5}');
do $$
begin
  -- a refused save leaves the record as it was
  if (select light_match ->> 'shadow' from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1') is distinct from '0.6' then
    raise exception 'a refused save changed the owner''s light record';
  end if;
end $$;

-- another account: reads nothing of the owner's set and saves nothing on it; it saves its own
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000b2';
do $$
begin
  if (select count(*) from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1') <> 0 then raise exception 'another account read the owner''s built set'; end if;
  if public.set_light_save('20000000-0000-0000-0000-0000000000b2', '{"shadow": 0.4}'::jsonb) <> '{"shadow": 0.4}'::jsonb then raise exception 'an account could not save a light record on its own set'; end if;
end $$;
select pg_temp.light_refused('another account saved a light record on the owner''s set', 'built set not found', '20000000-0000-0000-0000-0000000000a1', '{"shadow": 0.1}');
select pg_temp.light_refused('another account cleared the owner''s light record', 'built set not found', '20000000-0000-0000-0000-0000000000a1', null);

-- an anonymous session owns a set and still cannot save a light record on it
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.light_refused('an anonymous session saved a light record', 'anonymous session', '20000000-0000-0000-0000-0000000000c3', '{"shadow": 0.5}');

-- with nobody signed in, nothing is saved
set local "request.jwt.claim.sub" = '';
select pg_temp.light_refused('a light record was saved with nobody signed in', 'not signed in', '20000000-0000-0000-0000-0000000000a1', '{"shadow": 0.5}');

-- the owner's record is still the one they saved; null clears it, and so does a JSON null
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';
do $$
begin
  if (select light_match ->> 'shadow' from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1') is distinct from '0.6' then
    raise exception 'another account, an anonymous session or nobody changed the owner''s light record';
  end if;
  if public.set_light_save('20000000-0000-0000-0000-0000000000a1', null) is not null then raise exception 'clearing the light record answered with a record'; end if;
  if (select light_match from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1') is not null then raise exception 'null did not clear the owner''s light record'; end if;
  perform public.set_light_save('20000000-0000-0000-0000-0000000000a1', '{"contact": 0.2}'::jsonb);
  if public.set_light_save('20000000-0000-0000-0000-0000000000a1', 'null'::jsonb) is not null then raise exception 'a JSON null did not clear the light record'; end if;
  if (select light_match from public.built_sets where id = '20000000-0000-0000-0000-0000000000a1') is not null then raise exception 'a JSON null did not clear the owner''s light record'; end if;
end $$;
reset role;

rollback;

\echo 'mask_ins: all assertions hold'
