-- A shot guide: one shot's camera move and blocking, rendered from a built set as a guide clip.
-- Class C (storage, orchestration, rendering). Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq,
-- after the PR is merged. Not with the Supabase CLI. NOT APPLIED by the PR that adds this file.
--
-- Why (Fendi, 10 Dec 2026): "we were supposed to build thr 3D scene out with the movements and then generate it
-- inside higgsfield seedance to get precise movements, character and scene continuity. It looks like you are
-- building a full virtual reality cgi set and placing me in that world when that was never the workflow". So the
-- built set is a guide: layout, positions, the camera's path, the blocking. A shot guide is that guide for one
-- shot: a spec (guide format version 1, workers/blender/README.md, "A shot guide") names the built set and the
-- plan revision it was written for, the shot, a count of frames, a keyed camera and the people. A $0 job renders
-- it on the owner's Studio worker. The final picture is generated from the guide later, by a paid step that is
-- not here. Nothing here generates a picture, and nothing here changes a take, a shot's selection or a cut.
--
-- A client can read and delete its own guides and cannot write one. A spec is stored only by save_shot_guide
-- below; a render is queued only by queue_shot_guide; the result (the report and the clip's path) is written only
-- by edit-render-worker-api (service role) from a report it checks against the spec. SQL does not run the full
-- spec check: it holds the spec to being a version 1 record of a sane size that names a set and a shot of this
-- project. The full check (workers/blender/shotGuide.mjs and its edge copy) runs before a save in avt-mcp, again
-- in the worker API before a job is handed over, and again on the Studio before Blender starts. The job carries
-- the guide's id and spec revision and no path, command or number: the spec is read from the guide's own row and
-- the plan from the set's own row.
--
-- Rollback:
--   drop function public.queue_shot_guide(uuid);
--   drop function public.save_shot_guide(uuid, uuid, text, jsonb);
--   drop table public.shot_guides;

create table if not exists public.shot_guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  -- the shot this guide is for, and the built set it is rendered from: both are copied out of the spec by
  -- save_shot_guide, which checks each is this user's in this project
  shot_id uuid not null references public.shots(id) on delete cascade,
  set_id uuid not null references public.built_sets(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- guide format version 1: set, shot_id, frames, size, camera, people
  spec jsonb not null,
  -- goes up by one each time the spec is saved
  spec_revision integer not null default 1 check (spec_revision >= 1),
  -- draft: saved, not rendered at this revision. complete: rendered; what the report warns about changed nothing.
  status text not null default 'draft' check (status in ('draft', 'queued', 'rendering', 'complete', 'failed')),
  -- the edit_renders row of the newest render
  last_job_id uuid,
  -- where the guide clip is kept in the project-exports bucket, set when a render is accepted
  clip_path text,
  -- the camera as rendered on every frame, the people, the void and the warnings, set when a render is accepted
  report jsonb,
  -- the spec revision clip_path and report were rendered from
  rendered_revision integer,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shot_guides_project_created_idx on public.shot_guides (project_id, created_at desc);
create index if not exists shot_guides_shot_idx on public.shot_guides (shot_id);
create index if not exists shot_guides_set_idx on public.shot_guides (set_id);

alter table public.shot_guides enable row level security;

drop policy if exists "Owners read own shot_guides" on public.shot_guides;
create policy "Owners read own shot_guides"
  on public.shot_guides for select
  using (user_id = auth.uid());

drop policy if exists "Owners delete own shot_guides" on public.shot_guides;
create policy "Owners delete own shot_guides"
  on public.shot_guides for delete
  using (user_id = auth.uid());

-- No insert or update policy, and no insert or update grant: a signed-in client cannot write a spec past the
-- door below, and cannot write a report or a clip path at all.
revoke all on table public.shot_guides from anon, authenticated;
grant select, delete on table public.shot_guides to authenticated;
-- the worker API fills the row in with the service role; said outright, not left to default privileges
grant all on table public.shot_guides to service_role;

comment on table public.shot_guides is
  'A shot guide: one shot''s camera move and blocking, rendered from a built set as a guide clip (guide format version 1). The spec is written only by save_shot_guide; clip_path and report only by edit-render-worker-api after a shot-guide job on the owner''s Studio worker. A guide is not the final picture.';

-- Store a spec. p_guide_id null makes a new guide; otherwise that guide's spec is replaced and its revision goes up.
create or replace function public.save_shot_guide(
  p_project_id uuid,
  p_guide_id uuid,
  p_name text,
  p_spec jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_set uuid;
  v_shot uuid;
  v_guide uuid;
  v_status text;
  v_job uuid;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot save a shot guide';
  end if;
  if p_project_id is null then
    raise exception 'the project is required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'the name has to be 1 to 80 characters';
  end if;
  if p_spec is null or jsonb_typeof(p_spec) <> 'object' then
    raise exception 'the guide has to be a JSON record';
  end if;
  if octet_length(p_spec::text) > 150000 then
    raise exception 'the guide is too large to store';
  end if;
  -- "is distinct from": a missing version is null, and null <> 1 would let the guide through
  if jsonb_typeof(p_spec -> 'version') is distinct from 'number' or (p_spec ->> 'version') is distinct from '1' then
    raise exception 'the guide has to say "version": 1';
  end if;
  if jsonb_typeof(p_spec -> 'camera') is distinct from 'object'
     or jsonb_typeof(p_spec -> 'set') is distinct from 'object'
     or jsonb_typeof(p_spec -> 'frames') is distinct from 'number' then
    raise exception 'the guide has to have a set, frames and a camera';
  end if;
  -- the full check is the edge function's and the worker's; this keeps the row from being a store for anything else
  if coalesce(p_spec -> 'set' ->> 'id', '') !~ v_uuid or coalesce(p_spec ->> 'shot_id', '') !~ v_uuid then
    raise exception 'the guide has to name its built set (set.id) and its shot (shot_id)';
  end if;
  v_set := (p_spec -> 'set' ->> 'id')::uuid;
  v_shot := (p_spec ->> 'shot_id')::uuid;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  -- the set and the shot are this user's, in this project: a guide cannot name another account's, or another project's
  if not exists (select 1 from public.built_sets where id = v_set and user_id = v_uid and project_id = p_project_id) then
    raise exception 'built set not found in this project';
  end if;
  if not exists (select 1 from public.shots where id = v_shot and user_id = v_uid and project_id = p_project_id) then
    raise exception 'shot not found in this project';
  end if;

  -- two saves at the same moment are answered one after the other
  perform pg_advisory_xact_lock(hashtextextended('shot_guides:' || p_project_id::text, 0));

  if p_guide_id is null then
    select count(*) into v_count from public.shot_guides where user_id = v_uid and project_id = p_project_id;
    if v_count >= 200 then
      raise exception 'this project already has 200 shot guides. Delete one first.';
    end if;
    insert into public.shot_guides (user_id, project_id, shot_id, set_id, name, spec, spec_revision, status)
    values (v_uid, p_project_id, v_shot, v_set, v_name, p_spec, 1, 'draft')
    returning id into v_guide;
    return v_guide;
  end if;

  select g.status, g.last_job_id into v_status, v_job
  from public.shot_guides g
  where g.id = p_guide_id and g.user_id = v_uid and g.project_id = p_project_id
  for update;
  if not found then
    raise exception 'shot guide not found in this project';
  end if;
  -- a spec is not changed under a render that is running: the render would be of a spec nobody can read any more
  if v_status in ('queued', 'rendering')
     and exists (select 1 from public.edit_renders r where r.id = v_job and r.status in ('queued', 'rendering')) then
    raise exception 'this guide is being rendered. Wait for the render to end, then save the guide.';
  end if;

  update public.shot_guides
     set name = v_name,
         shot_id = v_shot,
         set_id = v_set,
         spec = p_spec,
         spec_revision = spec_revision + 1,
         status = 'draft',
         error = null,
         updated_at = now()
   where id = p_guide_id;
  return p_guide_id;
end $$;

revoke all on function public.save_shot_guide(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.save_shot_guide(uuid, uuid, text, jsonb) to authenticated;

comment on function public.save_shot_guide(uuid, uuid, text, jsonb) is
  'Store a shot guide''s spec (guide format version 1). A null guide id makes a new guide; otherwise the guide''s spec is replaced and its revision goes up by one. Holds the spec to being a version 1 record of a sane size that names a built set and a shot of this project and this user; the full check runs in avt-mcp, in the worker API and on the Studio. Returns the guide id.';

-- Queue the $0 render of a guide at its current spec revision. Returns the job id.
create or replace function public.queue_shot_guide(
  p_guide_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_project uuid;
  v_shot uuid;
  v_set uuid;
  v_status text;
  v_revision integer;
  v_last uuid;
  v_wanted text;
  v_plan_revision integer;
  v_live record;
  v_job uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a shot guide';
  end if;
  if p_guide_id is null then
    raise exception 'the guide is required';
  end if;

  -- two calls at the same moment are answered one after the other, so the second one finds the first one's job
  perform pg_advisory_xact_lock(hashtextextended('queue_shot_guide:' || p_guide_id::text, 0));

  select g.project_id, g.shot_id, g.set_id, g.status, g.spec_revision, g.last_job_id, g.spec -> 'set' ->> 'plan_revision'
    into v_project, v_shot, v_set, v_status, v_revision, v_last, v_wanted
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
  select s.plan_revision into v_plan_revision
  from public.built_sets s
  where s.id = v_set and s.user_id = v_uid and s.project_id = v_project;
  if not found then
    raise exception 'built set not found in this project';
  end if;
  -- a guide is a camera move through one plan: when the plan has been saved again, the guide is checked against
  -- the new plan and saved for it before it is rendered. "is distinct from": a missing number never matches
  if v_wanted is distinct from v_plan_revision::text then
    raise exception 'this guide was written for revision % of the set''s plan, and the plan is now at revision %. Save the guide for the plan as it is now, then queue it.', coalesce(v_wanted, 'none'), v_plan_revision;
  end if;

  if v_status in ('queued', 'rendering') then
    select r.id, r.settings into v_live
    from public.edit_renders r
    where r.id = v_last and r.user_id = v_uid and r.status in ('queued', 'rendering');
    if found then
      -- the same render asked for twice is one render
      if (v_live.settings ->> 'spec_revision')::integer = v_revision then
        return v_live.id;
      end if;
      raise exception 'this guide is already being rendered. Wait for that render to end, then queue it again.';
    end if;
    -- its job ended without finishing it (cancelled, or the worker stopped three times): it is not rendering any more
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, v_project, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'shot-guide',
      'shot_id', v_shot,
      'guide_id', p_guide_id,
      'spec_revision', v_revision,
      'set_id', v_set,
      'plan_revision', v_plan_revision,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_job;

  update public.shot_guides
     set status = 'queued',
         last_job_id = v_job,
         error = null,
         updated_at = now()
   where id = p_guide_id;
  return v_job;
end $$;

revoke all on function public.queue_shot_guide(uuid) from public, anon;
grant execute on function public.queue_shot_guide(uuid) to authenticated;

comment on function public.queue_shot_guide(uuid) is
  'Queue the $0 render of a shot guide at its current spec revision, for the owner''s Studio worker: the built set drawn from its plan, the people in place, the camera on its keys, a silent guide clip, three stills and a report. Refuses when the set''s plan has been saved again since the guide was written. Carries the guide id and spec revision, no path and no command. Returns the job id.';

notify pgrst, 'reload schema';
