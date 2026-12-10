-- Holds 20261210220000_shot_guides.sql. Runs with every migration applied (scripts/db/throwaway.sh).
-- NOT YET RUN (10 Dec 2026): written on a machine with no Postgres. The first run on a throwaway may need a fix here.
-- A spec is written only through save_shot_guide and a render queued only through queue_shot_guide, both by the
-- project's owner, for a built set and a shot that are theirs in that project. A render is not queued through a
-- plan that was saved again. Another account cannot read, save over, or queue the owner's guide. A client cannot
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
       ('30000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2', 1, 0, 4, 'c001'),
       ('30000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 1, 0, 4, 'c001'),
       ('30000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', 1, 0, 4, 'c001');

-- built sets, written as the table's owner: one of the owner's in each of their projects, one of another account's
insert into public.built_sets (id, user_id, project_id, name, plan, plan_revision)
values ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Palace', '{"version":1}'::jsonb, 3),
       ('20000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a2', 'Elsewhere', '{"version":1}'::jsonb, 1),
       ('20000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 'Theirs', '{"version":1}'::jsonb, 1),
       ('20000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c3', 'Guest', '{"version":1}'::jsonb, 1);

create temporary table seen (k text primary key, v uuid) on commit drop;
grant all on table seen to authenticated;

-- a spec that names the given set, plan revision and shot; SQL holds a spec only to this outline
create function pg_temp.spec(p_set text, p_revision int, p_shot text) returns jsonb language sql as $$
  select jsonb_build_object('version', 1, 'set', jsonb_build_object('id', p_set, 'plan_revision', p_revision), 'shot_id', p_shot,
    'frames', 12, 'camera', jsonb_build_object('keys', '[]'::jsonb));
$$;
grant execute on function pg_temp.spec(text, int, text) to authenticated;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

-- the owner stores a guide, then stores it again: one guide, revision 2, still a draft, its shot and set copied out
do $$
declare
  v_spec jsonb := pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1');
  v_guide uuid;
  v_again uuid;
  r record;
begin
  v_guide := public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, '  B1   push in ', v_spec);
  insert into seen values ('guide', v_guide);
  v_again := public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', v_guide, 'B1 push in', v_spec);
  if v_again <> v_guide then raise exception 'a second save made a second guide'; end if;
  select * into r from public.shot_guides where id = v_guide;
  if not found then raise exception 'the owner cannot read their own guide'; end if;
  if r.spec_revision <> 2 then raise exception 'expected revision 2, saw %', r.spec_revision; end if;
  if r.status <> 'draft' then raise exception 'expected a draft, saw %', r.status; end if;
  if r.name <> 'B1 push in' then raise exception 'the name was not tidied: %', r.name; end if;
  if r.shot_id <> '30000000-0000-0000-0000-0000000000a1' or r.set_id <> '20000000-0000-0000-0000-0000000000a1' then
    raise exception 'the row does not name the spec''s shot and set';
  end if;
end $$;

-- what SQL itself refuses: a spec that is not version 1, and one that names no set or no shot
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'bad',
    pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1') || '{"version": 2}'::jsonb);
  raise exception 'a version 2 guide was stored';
exception when others then
  if sqlerrm not like '%"version": 1%' then raise; end if;
end $$;
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'bad', pg_temp.spec('the palace', 3, '30000000-0000-0000-0000-0000000000a1'));
  raise exception 'a guide that names no set was stored';
exception when others then
  if sqlerrm not like '%has to name its built set%' then raise; end if;
end $$;
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'bad',
    pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1') - 'camera');
  raise exception 'a guide with no camera was stored';
exception when others then
  if sqlerrm not like '%a set, frames and a camera%' then raise; end if;
end $$;

-- a set or a shot of the owner's OTHER project, or of another account, is not one a guide may name
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'x', pg_temp.spec('20000000-0000-0000-0000-0000000000a2', 1, '30000000-0000-0000-0000-0000000000a1'));
  raise exception 'a guide was stored for a set of another project';
exception when others then
  if sqlerrm not like '%built set not found in this project%' then raise; end if;
end $$;
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'x', pg_temp.spec('20000000-0000-0000-0000-0000000000b2', 1, '30000000-0000-0000-0000-0000000000a1'));
  raise exception 'a guide was stored for another account''s set';
exception when others then
  if sqlerrm not like '%built set not found in this project%' then raise; end if;
end $$;
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'x', pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a2'));
  raise exception 'a guide was stored for a shot of another project';
exception when others then
  if sqlerrm not like '%shot not found in this project%' then raise; end if;
end $$;
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'x', pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000b2'));
  raise exception 'a guide was stored for another account''s shot';
exception when others then
  if sqlerrm not like '%shot not found in this project%' then raise; end if;
end $$;

-- a client cannot write the row past the door
do $$
begin
  insert into public.shot_guides (user_id, project_id, shot_id, set_id, name, spec)
  values ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'direct', '{}'::jsonb);
  raise exception 'a client inserted a guide directly';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.shot_guides set status = 'complete', clip_path = 'x/y/guide.mp4' where id = (select v from seen where k = 'guide');
  raise exception 'a client wrote a result onto its own guide';
exception when insufficient_privilege then null;
end $$;

-- the owner queues a render: one job that names the guide and its revision, and nothing else to run
do $$
declare
  v_guide uuid := (select v from seen where k = 'guide');
  v_job uuid;
  v_same uuid;
  r record;
begin
  v_job := public.queue_shot_guide(v_guide);
  insert into seen values ('job', v_job);
  v_same := public.queue_shot_guide(v_guide);
  if v_same <> v_job then raise exception 'the same render asked for twice made two jobs'; end if;
  select status, last_job_id into r from public.shot_guides where id = v_guide;
  if r.status <> 'queued' or r.last_job_id <> v_job then raise exception 'the guide does not name its job: % %', r.status, r.last_job_id; end if;
  begin
    perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', v_guide, 'B1 push in',
      pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1'));
    raise exception 'the spec was changed under a queued render';
  exception when others then
    if sqlerrm not like '%is being rendered%' then raise; end if;
  end;
end $$;

-- a guide written for a plan revision that is not the set's is stored (the early word is the MCP tool's) and not queued
do $$
declare
  v_old uuid;
begin
  v_old := public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'old plan',
    pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 2, '30000000-0000-0000-0000-0000000000a1'));
  insert into seen values ('old', v_old);
  begin
    perform public.queue_shot_guide(v_old);
    raise exception 'a render was queued through a plan that was saved again';
  exception when others then
    if sqlerrm not like '%written for revision 2 of the set''s plan, and the plan is now at revision 3%' then raise; end if;
  end;
end $$;

-- another account: sees nothing, saves nothing, queues nothing, deletes nothing
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000b2';
do $$
declare
  v_guide uuid := (select v from seen where k = 'guide');
  v_spec jsonb := pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1');
  n int;
begin
  select count(*) into n from public.shot_guides;
  if n <> 0 then raise exception 'another account read % of the owner''s guides', n; end if;
  delete from public.shot_guides where id = v_guide;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another account deleted the owner''s guide'; end if;
  begin
    perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'theirs', v_spec);
    raise exception 'another account stored a guide in the owner''s project';
  exception when others then
    if sqlerrm not like '%project not found%' then raise; end if;
  end;
  begin
    -- in their own project, for the owner's set and shot
    perform public.save_shot_guide('10000000-0000-0000-0000-0000000000b2', null, 'theirs', v_spec);
    raise exception 'another account stored a guide for the owner''s set';
  exception when others then
    if sqlerrm not like '%built set not found in this project%' then raise; end if;
  end;
  begin
    perform public.save_shot_guide('10000000-0000-0000-0000-0000000000b2', v_guide, 'theirs',
      pg_temp.spec('20000000-0000-0000-0000-0000000000b2', 1, '30000000-0000-0000-0000-0000000000b2'));
    raise exception 'another account saved over the owner''s guide';
  exception when others then
    if sqlerrm not like '%shot guide not found in this project%' then raise; end if;
  end;
  begin
    perform public.queue_shot_guide(v_guide);
    raise exception 'another account queued a render of the owner''s guide';
  exception when others then
    if sqlerrm not like '%shot guide not found%' then raise; end if;
  end;
end $$;

-- an anonymous session owns a project, a set and a shot and still cannot store a guide
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000c3';
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000c3', null, 'guest',
    pg_temp.spec('20000000-0000-0000-0000-0000000000c3', 1, '30000000-0000-0000-0000-0000000000c3'));
  raise exception 'an anonymous session stored a guide';
exception when others then
  if sqlerrm not like '%anonymous session%' then raise; end if;
end $$;

-- with nobody signed in, nothing is stored
set local "request.jwt.claim.sub" = '';
do $$
begin
  perform public.save_shot_guide('10000000-0000-0000-0000-0000000000a1', null, 'nobody',
    pg_temp.spec('20000000-0000-0000-0000-0000000000a1', 3, '30000000-0000-0000-0000-0000000000a1'));
  raise exception 'a guide was stored with nobody signed in';
exception when others then
  if sqlerrm not like '%not signed in%' then raise; end if;
end $$;

reset role;
do $$
declare
  r record;
begin
  select user_id, job_kind, status, settings, cost_usd into r from public.edit_renders where id = (select v from seen where k = 'job');
  if not found then raise exception 'the job row is missing'; end if;
  if r.user_id <> '00000000-0000-0000-0000-0000000000a1' or r.job_kind <> 'blender' or r.status <> 'queued' or r.cost_usd <> 0 then
    raise exception 'the job is not the owner''s queued $0 Blender job';
  end if;
  if r.settings ->> 'method_id' <> 'shot-guide' or (r.settings ->> 'guide_id')::uuid <> (select v from seen where k = 'guide')
     or (r.settings ->> 'spec_revision')::int <> 2 or (r.settings ->> 'plan_revision')::int <> 3
     or (r.settings ->> 'shot_id')::uuid <> '30000000-0000-0000-0000-0000000000a1' or (r.settings ->> 'set_id')::uuid <> '20000000-0000-0000-0000-0000000000a1' then
    raise exception 'the job does not carry the guide, its revision, the shot and the set: %', r.settings;
  end if;
  if r.settings ? 'spec' or r.settings ? 'plan' then raise exception 'the job carries a spec or a plan of its own'; end if;
  if (select count(*) from public.shot_guides) <> 2 then raise exception 'expected two guides in all'; end if;
  if (select count(*) from public.edit_renders where settings ->> 'method_id' = 'shot-guide') <> 1 then raise exception 'expected one render job in all'; end if;
end $$;

rollback;

\echo 'shot_guides: all assertions hold'
