-- Holds 20261210180000_built_sets.sql. Runs with every migration applied (scripts/db/throwaway.sh).
-- NOT YET RUN (10 Dec 2026): written on a machine with no Postgres. The first run on a throwaway may need a fix here.
-- A plan is written only through save_built_set_plan and a build queued only through queue_set_build, both by the
-- project's owner. Another account cannot read, save over, or queue the owner's set. A client cannot write the row.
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
values ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'Meditate');
insert into public.video_projects (id, user_id, title)
values ('10000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000c3', 'Guest');

create temporary table seen (k text primary key, v uuid) on commit drop;
grant all on table seen to authenticated;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

-- the owner stores a plan, then stores it again: one set, revision 2, still a draft
do $$
declare
  v_plan jsonb := '{"version":1,"name":"t","materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb;
  v_set uuid;
  v_again uuid;
  r record;
begin
  v_set := public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, '  Meditate   palace ', v_plan);
  insert into seen values ('set', v_set);
  v_again := public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', v_set, 'Meditate palace', v_plan);
  if v_again <> v_set then raise exception 'a second save made a second set'; end if;
  select * into r from public.built_sets where id = v_set;
  if not found then raise exception 'the owner cannot read their own set'; end if;
  if r.plan_revision <> 2 then raise exception 'expected revision 2, saw %', r.plan_revision; end if;
  if r.status <> 'draft' then raise exception 'expected a draft, saw %', r.status; end if;
  if r.name <> 'Meditate palace' then raise exception 'the name was not tidied: %', r.name; end if;
end $$;

-- what SQL itself refuses: a plan that is not version 1, and one that writes more than 600 objects
do $$
begin
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, 'bad', '{"version":2,"materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
  raise exception 'a version 2 plan was stored';
exception when others then
  if sqlerrm not like '%"version": 1%' then raise; end if;
end $$;
do $$
declare
  v_objects jsonb := (select jsonb_agg(jsonb_build_object('name', 'b' || i, 'kind', 'box')) from generate_series(1, 601) i);
begin
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, 'big',
    jsonb_build_object('version', 1, 'materials', '{}'::jsonb, 'objects', v_objects, 'sky', '{}'::jsonb, 'ground', '{}'::jsonb));
  raise exception 'a plan of 601 objects was stored';
exception when others then
  if sqlerrm not like '%more than 600 objects%' then raise; end if;
end $$;

-- a client cannot write the row past the door
do $$
begin
  insert into public.built_sets (user_id, project_id, name, plan)
  values ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'direct', '{}'::jsonb);
  raise exception 'a client inserted a set directly';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  update public.built_sets set status = 'complete', blend_path = 'x/y/z.blend' where id = (select v from seen where k = 'set');
  raise exception 'a client wrote a result onto its own set';
exception when insufficient_privilege then null;
end $$;

-- the owner queues a build: one job that names the set and its revision, and nothing else to run
do $$
declare
  v_set uuid := (select v from seen where k = 'set');
  v_job uuid;
  v_same uuid;
  r record;
begin
  v_job := public.queue_set_build(v_set, true);
  insert into seen values ('job', v_job);
  v_same := public.queue_set_build(v_set, true);
  if v_same <> v_job then raise exception 'the same build asked for twice made two jobs'; end if;
  select status, last_job_id into r from public.built_sets where id = v_set;
  if r.status <> 'queued' or r.last_job_id <> v_job then raise exception 'the set does not name its job: % %', r.status, r.last_job_id; end if;
  begin
    perform public.queue_set_build(v_set, false);
    raise exception 'a second, different build was queued over the first';
  exception when others then
    if sqlerrm not like '%already being built%' then raise; end if;
  end;
  begin
    perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', v_set, 'Meditate palace',
      '{"version":1,"materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
    raise exception 'the plan was changed under a queued build';
  exception when others then
    if sqlerrm not like '%is being built%' then raise; end if;
  end;
end $$;

-- another account: sees nothing, saves nothing, queues nothing, deletes nothing
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000b2';
do $$
declare
  v_set uuid := (select v from seen where k = 'set');
  v_plan jsonb := '{"version":1,"materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb;
  n int;
begin
  select count(*) into n from public.built_sets;
  if n <> 0 then raise exception 'another account read % of the owner''s sets', n; end if;
  delete from public.built_sets where id = v_set;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'another account deleted the owner''s set'; end if;
  begin
    perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, 'theirs', v_plan);
    raise exception 'another account stored a set in the owner''s project';
  exception when others then
    if sqlerrm not like '%project not found%' then raise; end if;
  end;
  begin
    perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', v_set, 'theirs', v_plan);
    raise exception 'another account saved over the owner''s plan';
  exception when others then
    if sqlerrm not like '%project not found%' and sqlerrm not like '%set not found%' then raise; end if;
  end;
  begin
    perform public.queue_set_build(v_set, true);
    raise exception 'another account queued a build of the owner''s set';
  exception when others then
    if sqlerrm not like '%set not found%' then raise; end if;
  end;
end $$;

-- an anonymous session owns a project and still cannot store a plan
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000c3';
do $$
begin
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000c3', null, 'guest',
    '{"version":1,"materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
  raise exception 'an anonymous session stored a plan';
exception when others then
  if sqlerrm not like '%anonymous session%' then raise; end if;
end $$;

-- with nobody signed in, nothing is stored
set local "request.jwt.claim.sub" = '';
do $$
begin
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, 'nobody',
    '{"version":1,"materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
  raise exception 'a plan was stored with nobody signed in';
exception when others then
  if sqlerrm not like '%not signed in%' then raise; end if;
end $$;

reset role;
do $$
declare
  r record;
begin
  select user_id, job_kind, status, settings into r from public.edit_renders where id = (select v from seen where k = 'job');
  if not found then raise exception 'the job row is missing'; end if;
  if r.user_id <> '00000000-0000-0000-0000-0000000000a1' or r.job_kind <> 'blender' or r.status <> 'queued' then
    raise exception 'the job is not the owner''s queued Blender job';
  end if;
  if r.settings ->> 'method_id' <> 'set-build' or (r.settings ->> 'set_id')::uuid <> (select v from seen where k = 'set')
     or (r.settings ->> 'plan_revision')::int <> 2 or (r.settings ->> 'preview')::boolean is not true then
    raise exception 'the job does not carry the set, its revision and the preview size: %', r.settings;
  end if;
  if (select count(*) from public.built_sets) <> 1 then raise exception 'expected one set in all'; end if;
end $$;

rollback;

\echo 'built_sets: all assertions hold'
