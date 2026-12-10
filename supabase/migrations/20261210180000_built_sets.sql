-- A built set: a film set modelled as real geometry in Blender from a plan stored with the project.
-- Class C (storage, orchestration, rendering). Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq,
-- after the PR is merged. Not with the Supabase CLI.
--
-- Why (Fendi, 10 Dec 2026): "We should be building out the entire 3D set for the entire palace and terrace ...
-- No more shortcuts or halfway renders ... building the entire set out in actual 3D with character and camera
-- motion". Until now a set was one still on a depth mesh, and a camera that travelled sideways ran out of picture.
-- A built set is every wall, post, flag and mountain as an object, so a camera can stand anywhere. Everything about
-- one set is data: the plan (plan format version 1, workers/blender/README.md, "A built set"). Nothing about one
-- video is in the tool. $0. Nothing here generates a picture, and nothing here changes a take, a shot or a cut.
--
-- A client can read and delete its own sets and cannot write one. A plan is stored only by save_built_set_plan
-- below; a build is queued only by queue_set_build; the result (the scene file's path and the report) is written
-- only by edit-render-worker-api (service role) from counts it checks again. SQL does not run the full plan check:
-- it holds the plan to being a version 1 record of a sane size. The full check (workers/blender/setPlan.mjs and its
-- edge copy) runs before a save in the app and in avt-mcp, again in the worker API before a job is handed over,
-- and again on the Studio before Blender starts. The job carries the set's id and plan revision and no path,
-- command or number: the plan is read from the set's own row.
--
-- Rollback:
--   drop function public.queue_set_build(uuid, boolean);
--   drop function public.save_built_set_plan(uuid, uuid, text, jsonb);
--   drop table public.built_sets;

create table if not exists public.built_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- plan format version 1: materials, objects, sky, views, orbits, ground
  plan jsonb not null,
  -- goes up by one each time the plan is saved
  plan_revision integer not null default 1 check (plan_revision >= 1),
  -- draft: saved, not built at this revision. complete: built, and no rendered frame shows void.
  -- incomplete: built, and a frame shows void (or nothing was rendered to measure).
  status text not null default 'draft' check (status in ('draft', 'queued', 'building', 'complete', 'incomplete', 'failed')),
  -- the edit_renders row of the newest build
  last_job_id uuid,
  -- where the built scene (.blend) is kept in the project-exports bucket, set when a build is accepted
  blend_path text,
  -- what was built and the void count of every rendered frame, set when a build is accepted
  report jsonb,
  -- the plan revision blend_path and report were built from
  built_revision integer,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists built_sets_project_created_idx on public.built_sets (project_id, created_at desc);

alter table public.built_sets enable row level security;

drop policy if exists "Owners read own built_sets" on public.built_sets;
create policy "Owners read own built_sets"
  on public.built_sets for select
  using (user_id = auth.uid());

drop policy if exists "Owners delete own built_sets" on public.built_sets;
create policy "Owners delete own built_sets"
  on public.built_sets for delete
  using (user_id = auth.uid());

-- No insert or update policy, and no insert or update grant: a signed-in client cannot write a plan past the
-- door below, and cannot write a report or a scene path at all.
revoke all on table public.built_sets from anon, authenticated;
grant select, delete on table public.built_sets to authenticated;
-- the worker API fills the row in with the service role; said outright, not left to default privileges
grant all on table public.built_sets to service_role;

comment on table public.built_sets is
  'A built set: a film set modelled as real geometry in Blender from a plan (plan format version 1). The plan is written only by save_built_set_plan; blend_path and report only by edit-render-worker-api after a set-build job on the owner''s Studio worker.';

-- Store a plan. p_set_id null makes a new set; otherwise that set's plan is replaced and its revision goes up.
create or replace function public.save_built_set_plan(
  p_project_id uuid,
  p_set_id uuid,
  p_name text,
  p_plan jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_set uuid;
  v_status text;
  v_job uuid;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot save a set plan';
  end if;
  if p_project_id is null then
    raise exception 'the project is required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'the name has to be 1 to 80 characters';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'object' then
    raise exception 'the plan has to be a JSON record';
  end if;
  if octet_length(p_plan::text) > 600000 then
    raise exception 'the plan is too large to store';
  end if;
  -- "is distinct from": a missing version is null, and null <> 1 would let the plan through
  if jsonb_typeof(p_plan -> 'version') is distinct from 'number' or (p_plan ->> 'version') is distinct from '1' then
    raise exception 'the plan has to say "version": 1';
  end if;
  if jsonb_typeof(p_plan -> 'objects') is distinct from 'array'
     or jsonb_typeof(p_plan -> 'materials') is distinct from 'object'
     or jsonb_typeof(p_plan -> 'sky') is distinct from 'object'
     or jsonb_typeof(p_plan -> 'ground') is distinct from 'object' then
    raise exception 'the plan has to have materials, objects, sky and ground';
  end if;
  -- the full check is the edge function's and the worker's; this keeps the row from being a store for anything else
  if jsonb_array_length(p_plan -> 'objects') > 600 then
    raise exception 'the plan writes more than 600 objects';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;

  -- two saves at the same moment are answered one after the other
  perform pg_advisory_xact_lock(hashtextextended('built_sets:' || p_project_id::text, 0));

  if p_set_id is null then
    select count(*) into v_count from public.built_sets where user_id = v_uid and project_id = p_project_id;
    if v_count >= 50 then
      raise exception 'this project already has 50 sets. Delete one first.';
    end if;
    insert into public.built_sets (user_id, project_id, name, plan, plan_revision, status)
    values (v_uid, p_project_id, v_name, p_plan, 1, 'draft')
    returning id into v_set;
    return v_set;
  end if;

  select s.status, s.last_job_id into v_status, v_job
  from public.built_sets s
  where s.id = p_set_id and s.user_id = v_uid and s.project_id = p_project_id
  for update;
  if not found then
    raise exception 'set not found in this project';
  end if;
  -- a plan is not changed under a build that is running: the build would be of a plan nobody can read any more
  if v_status in ('queued', 'building')
     and exists (select 1 from public.edit_renders r where r.id = v_job and r.status in ('queued', 'rendering')) then
    raise exception 'this set is being built. Wait for the build to end, then save the plan.';
  end if;

  update public.built_sets
     set name = v_name,
         plan = p_plan,
         plan_revision = plan_revision + 1,
         status = 'draft',
         error = null,
         updated_at = now()
   where id = p_set_id;
  return p_set_id;
end $$;

revoke all on function public.save_built_set_plan(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.save_built_set_plan(uuid, uuid, text, jsonb) to authenticated;

comment on function public.save_built_set_plan(uuid, uuid, text, jsonb) is
  'Store a built set''s plan (plan format version 1). A null set id makes a new set; otherwise the set''s plan is replaced and its revision goes up by one. Holds the plan to being a version 1 record of a sane size; the full check runs in the app, in avt-mcp, in the worker API and on the Studio. Returns the set id.';

-- Queue the $0 build of a set at its current plan revision. Returns the job id.
create or replace function public.queue_set_build(
  p_set_id uuid,
  p_preview boolean default true
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_status text;
  v_revision integer;
  v_last uuid;
  v_preview boolean := coalesce(p_preview, true);
  v_live record;
  v_job uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a set build';
  end if;
  if p_set_id is null then
    raise exception 'the set is required';
  end if;

  -- two calls at the same moment are answered one after the other, so the second one finds the first one's job
  perform pg_advisory_xact_lock(hashtextextended('queue_set_build:' || p_set_id::text, 0));

  select s.project_id, s.status, s.plan_revision, s.last_job_id
    into v_project, v_status, v_revision, v_last
  from public.built_sets s
  where s.id = p_set_id and s.user_id = v_uid
  for update;
  if not found then
    raise exception 'set not found';
  end if;
  if not exists (select 1 from public.video_projects where id = v_project and user_id = v_uid) then
    raise exception 'project not found';
  end if;

  if v_status in ('queued', 'building') then
    select r.id, r.settings into v_live
    from public.edit_renders r
    where r.id = v_last and r.user_id = v_uid and r.status in ('queued', 'rendering');
    if found then
      -- the same build asked for twice is one build
      if (v_live.settings ->> 'plan_revision')::integer = v_revision
         and coalesce((v_live.settings ->> 'preview')::boolean, true) = v_preview then
        return v_live.id;
      end if;
      raise exception 'this set is already being built. Wait for that build to end, then build again.';
    end if;
    -- its job ended without finishing it (cancelled, or the worker stopped three times): it is not building any more
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, v_project, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'set-build',
      'shot_id', null,
      'set_id', p_set_id,
      'plan_revision', v_revision,
      'preview', v_preview,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_job;

  update public.built_sets
     set status = 'queued',
         last_job_id = v_job,
         error = null,
         updated_at = now()
   where id = p_set_id;
  return v_job;
end $$;

revoke all on function public.queue_set_build(uuid, boolean) from public, anon;
grant execute on function public.queue_set_build(uuid, boolean) to authenticated;

comment on function public.queue_set_build(uuid, boolean) is
  'Queue the $0 build of a built set at its current plan revision, for the owner''s Studio worker: every object in the plan as real geometry, a check still from each named view and a check clip of each orbit, with the void count of every frame. Preview size by default. Carries the set id and plan revision, no path and no command. Returns the job id.';

notify pgrst, 'reload schema';
