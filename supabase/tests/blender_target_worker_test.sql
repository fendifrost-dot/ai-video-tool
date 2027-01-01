-- Holds 20270101210000_blender_target_worker.sql. A targeted Blender job is claimed only by the worker whose
-- sent id matches. A claim with no id never takes a targeted job. Untargeted jobs are claimed as before.
-- A set or project default fills the target when the queue call names none.
\set ON_ERROR_STOP on
begin;

alter table auth.users add column if not exists is_anonymous boolean not null default false;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function public.queue_set_build(uuid, boolean, text) to authenticated;
grant execute on function public.set_default_blender_worker(uuid, text, uuid) to authenticated;
grant execute on function public.claim_edit_render_kinds(text, text[], uuid, text) to service_role;

insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.video_projects (id, user_id, title)
values ('10000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'CMEW');

create temporary table seen (k text primary key, v text) on commit drop;
grant all on table seen to authenticated;
grant all on table seen to service_role;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

do $$
declare
  v_plan jsonb := '{"version":1,"name":"t","materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb;
  v_set uuid;
  v_job uuid;
  v_target text;
begin
  v_set := public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', null, 'CMEW set', v_plan);
  insert into seen values ('set', v_set::text);

  -- omitted target, no default: untargeted, as today
  v_job := public.queue_set_build(v_set, true);
  insert into seen values ('open', v_job::text);
end $$;

reset role;

do $$
declare
  r record;
begin
  select target_worker_id, settings into r from public.edit_renders where id = (select v from seen where k = 'open')::uuid;
  if r.target_worker_id is not null then
    raise exception 'an untargeted build was pinned to %', r.target_worker_id;
  end if;
end $$;

-- a claim with no id still takes the untargeted job
set local role service_role;
do $$
declare
  v_id uuid;
begin
  select id into v_id from public.claim_edit_render_kinds('box:1:', array['blender'], '00000000-0000-0000-0000-0000000000a1', null);
  if v_id is distinct from (select v from seen where k = 'open')::uuid then
    raise exception 'an older claim with no id did not take the untargeted job';
  end if;
end $$;

reset role;
update public.edit_renders set status = 'complete', finished_at = now() where id = (select v from seen where k = 'open')::uuid;
update public.built_sets set status = 'complete' where id = (select v from seen where k = 'set')::uuid;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

do $$
declare
  v_set uuid := (select v from seen where k = 'set')::uuid;
  v_job uuid;
begin
  -- project default pins a later build
  perform public.set_default_blender_worker('10000000-0000-0000-0000-0000000000a1', 'gcp-l4-blender', null);
  -- save the plan again so the set is a draft and can be queued
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', v_set, 'CMEW set',
    '{"version":1,"name":"t","materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
  v_job := public.queue_set_build(v_set, true);
  insert into seen values ('project', v_job::text);
end $$;

reset role;

do $$
declare
  r record;
begin
  select target_worker_id, settings into r from public.edit_renders where id = (select v from seen where k = 'project')::uuid;
  if r.target_worker_id is distinct from 'gcp-l4-blender' then
    raise exception 'the project default did not pin the build: %', r.target_worker_id;
  end if;
  if r.settings ->> 'target_worker_id' is distinct from 'gcp-l4-blender' then
    raise exception 'the job settings do not name the target: %', r.settings;
  end if;
end $$;

set local role service_role;
do $$
declare
  v_id uuid;
  v_job uuid := (select v from seen where k = 'project')::uuid;
begin
  -- no id: must not take the targeted job
  select id into v_id from public.claim_edit_render_kinds('old:1:', array['blender'], '00000000-0000-0000-0000-0000000000a1', null);
  if v_id is not null then
    raise exception 'a claim with no id took a targeted job';
  end if;
  -- wrong id: must not take it
  select id into v_id from public.claim_edit_render_kinds('mac:1:mac-studio-blender', array['blender'], '00000000-0000-0000-0000-0000000000a1', 'mac-studio-blender');
  if v_id is not null then
    raise exception 'the Mac worker took a job pinned to gcp-l4-blender';
  end if;
  -- matching id: takes it
  select id into v_id from public.claim_edit_render_kinds('gcp:1:gcp-l4-blender', array['blender'], '00000000-0000-0000-0000-0000000000a1', 'gcp-l4-blender');
  if v_id is distinct from v_job then
    raise exception 'gcp-l4-blender did not take the job pinned to it';
  end if;
end $$;

reset role;
update public.edit_renders set status = 'complete', finished_at = now() where id = (select v from seen where k = 'project')::uuid;
update public.built_sets set status = 'complete' where id = (select v from seen where k = 'set')::uuid;

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

do $$
declare
  v_set uuid := (select v from seen where k = 'set')::uuid;
  v_job uuid;
begin
  -- set default wins over the project default
  perform public.set_default_blender_worker('10000000-0000-0000-0000-0000000000a1', 'mac-studio-blender', v_set);
  perform public.save_built_set_plan('10000000-0000-0000-0000-0000000000a1', v_set, 'CMEW set',
    '{"version":1,"name":"t","materials":{},"objects":[],"sky":{},"ground":{}}'::jsonb);
  v_job := public.queue_set_build(v_set, true);
  insert into seen values ('setdef', v_job::text);
end $$;

reset role;
update public.edit_renders set status = 'cancelled', finished_at = now() where id = (select v from seen where k = 'setdef')::uuid;
update public.built_sets set status = 'failed' where id = (select v from seen where k = 'set')::uuid;

set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';

do $$
declare
  v_set uuid := (select v from seen where k = 'set')::uuid;
  v_job uuid;
begin
  -- an explicit target wins over both defaults
  v_job := public.queue_set_build(v_set, true, 'gcp-l4-blender');
  insert into seen values ('explicit', v_job::text);
end $$;

reset role;

do $$
declare
  r record;
begin
  select target_worker_id into r from public.edit_renders where id = (select v from seen where k = 'setdef')::uuid;
  if r.target_worker_id is distinct from 'mac-studio-blender' then
    raise exception 'the set default did not win: %', r.target_worker_id;
  end if;
  select target_worker_id into r from public.edit_renders where id = (select v from seen where k = 'explicit')::uuid;
  if r.target_worker_id is distinct from 'gcp-l4-blender' then
    raise exception 'the explicit target did not win: %', r.target_worker_id;
  end if;
end $$;

-- a bad id is refused
set local role authenticated;
set local "request.jwt.claim.sub" = '00000000-0000-0000-0000-0000000000a1';
do $$
begin
  perform public.set_default_blender_worker('10000000-0000-0000-0000-0000000000a1', 'gcp l4', null);
  raise exception 'a bad default worker id was stored';
exception when others then
  if sqlerrm not like '%worker id%' then raise; end if;
end $$;

rollback;

\echo 'blender_target_worker: all assertions hold'
