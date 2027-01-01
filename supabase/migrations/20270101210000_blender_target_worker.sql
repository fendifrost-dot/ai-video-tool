-- Pin a Blender job to one worker. Class C (orchestration). Apply in Lovable's SQL editor on
-- project qoyxgnkvjukovkrvdaiq after the PR is merged. Not with the Supabase CLI.
--
-- Why: two Blender workers now claim the same queue. The first to ask takes the job. A set
-- build that needs the current worker (image assets, for one) can be taken by an older
-- worker and fail. A job may now name the worker that must run it (target_worker_id).
-- Untargeted jobs are claimed as today. A claim that sends no worker id never takes a
-- targeted job.
--
-- The id is the one the worker sends (AVT_WORKER_ID), for example gcp-l4-blender. It is
-- not the registered worker row's uuid: two hosts can share one worker secret.
--
-- Defaults, used when the queue call names no worker:
--   built_sets.default_blender_worker, then video_projects.default_blender_worker.
-- A mask-in reads the set from its guide.
--
-- Rollback:
--   drop trigger if exists edit_renders_fill_blender_target on public.edit_renders;
--   drop function if exists public.edit_renders_fill_blender_target();
--   drop function if exists public.set_default_blender_worker(uuid, text, uuid);
--   drop function if exists public.resolve_blender_target(text, uuid, uuid, uuid);
--   drop function if exists public.normalize_blender_worker_id(text);
--   re-apply claim_edit_render_kinds from 20261210010000_render_heartbeat.sql;
--   re-apply queue_set_build from 20261210180000_built_sets.sql;
--   re-apply queue_shot_guide from 20261210220000_shot_guides.sql;
--   re-apply queue_blender_job from 20261209230000_crane_subject_and_blender_jobs.sql;
--   re-apply queue_mask_in from 20261222030000_mask_in_occluder.sql;
--   alter table public.edit_renders drop column if exists target_worker_id;
--   alter table public.built_sets drop column if exists default_blender_worker;
--   alter table public.video_projects drop column if exists default_blender_worker;

alter table public.edit_renders add column if not exists target_worker_id text;
alter table public.built_sets add column if not exists default_blender_worker text;
alter table public.video_projects add column if not exists default_blender_worker text;

alter table public.edit_renders drop constraint if exists edit_renders_target_worker_id_check;
alter table public.edit_renders
  add constraint edit_renders_target_worker_id_check
  check (target_worker_id is null or target_worker_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$');

alter table public.built_sets drop constraint if exists built_sets_default_blender_worker_check;
alter table public.built_sets
  add constraint built_sets_default_blender_worker_check
  check (default_blender_worker is null or default_blender_worker ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$');

alter table public.video_projects drop constraint if exists video_projects_default_blender_worker_check;
alter table public.video_projects
  add constraint video_projects_default_blender_worker_check
  check (default_blender_worker is null or default_blender_worker ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$');

comment on column public.edit_renders.target_worker_id is
  'When set, only the Blender worker whose claim sends this id (AVT_WORKER_ID) may take the job. Null: any worker of the account, as before.';
comment on column public.built_sets.default_blender_worker is
  'Default target_worker_id for a build of this set, and for a shot guide or mask-in that uses it, when the queue call names none.';
comment on column public.video_projects.default_blender_worker is
  'Default target_worker_id for a Blender job of this project when the queue call names none and the set has no default of its own.';

create or replace function public.normalize_blender_worker_id(p_id text)
returns text
language plpgsql
immutable
as $$
declare
  v_id text := nullif(btrim(coalesce(p_id, '')), '');
begin
  if v_id is null then
    return null;
  end if;
  if v_id !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$' then
    raise exception 'target worker id must be letters, digits, dot, underscore or hyphen, 1 to 80 characters';
  end if;
  return v_id;
end $$;

revoke all on function public.normalize_blender_worker_id(text) from public, anon, authenticated;
grant execute on function public.normalize_blender_worker_id(text) to service_role;

-- Explicit id, else the set's default, else the project's. A mask-in names a guide, not a set:
-- the set is read from that guide when p_set_id is null.
create or replace function public.resolve_blender_target(
  p_explicit text,
  p_set_id uuid,
  p_project_id uuid,
  p_guide_id uuid default null
) returns text
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_id text;
  v_set uuid := p_set_id;
begin
  v_id := public.normalize_blender_worker_id(p_explicit);
  if v_id is not null then
    return v_id;
  end if;
  if v_set is null and p_guide_id is not null then
    select g.set_id into v_set from public.shot_guides g where g.id = p_guide_id;
  end if;
  if v_set is not null then
    select public.normalize_blender_worker_id(s.default_blender_worker) into v_id
    from public.built_sets s where s.id = v_set;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  if p_project_id is not null then
    select public.normalize_blender_worker_id(p.default_blender_worker) into v_id
    from public.video_projects p where p.id = p_project_id;
  end if;
  return v_id;
end $$;

revoke all on function public.resolve_blender_target(text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.resolve_blender_target(text, uuid, uuid, uuid) to service_role;

create or replace function public.edit_renders_fill_blender_target()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_set uuid;
  v_guide uuid;
  v_explicit text;
begin
  if new.job_kind is distinct from 'blender' then
    return new;
  end if;
  v_explicit := coalesce(new.target_worker_id, new.settings ->> 'target_worker_id');
  if new.settings ? 'set_id' and (new.settings ->> 'set_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_set := (new.settings ->> 'set_id')::uuid;
  end if;
  if new.settings ? 'guide_id' and (new.settings ->> 'guide_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_guide := (new.settings ->> 'guide_id')::uuid;
  end if;
  new.target_worker_id := public.resolve_blender_target(v_explicit, v_set, new.project_id, v_guide);
  if new.target_worker_id is not null then
    new.settings := coalesce(new.settings, '{}'::jsonb) || jsonb_build_object('target_worker_id', new.target_worker_id);
  end if;
  return new;
end $$;

drop trigger if exists edit_renders_fill_blender_target on public.edit_renders;
create trigger edit_renders_fill_blender_target
  before insert on public.edit_renders
  for each row
  execute function public.edit_renders_fill_blender_target();

-- Store or clear the default worker for a project, or for one set of that project.
create or replace function public.set_default_blender_worker(
  p_project_id uuid,
  p_worker_id text,
  p_set_id uuid default null
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot set a default Blender worker';
  end if;
  if p_project_id is null then
    raise exception 'the project is required';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  v_id := public.normalize_blender_worker_id(p_worker_id);
  if p_set_id is null then
    update public.video_projects
       set default_blender_worker = v_id, updated_at = now()
     where id = p_project_id and user_id = v_uid;
    return v_id;
  end if;
  update public.built_sets
     set default_blender_worker = v_id, updated_at = now()
   where id = p_set_id and user_id = v_uid and project_id = p_project_id;
  if not found then
    raise exception 'set not found in this project';
  end if;
  return v_id;
end $$;

revoke all on function public.set_default_blender_worker(uuid, text, uuid) from public, anon;
grant execute on function public.set_default_blender_worker(uuid, text, uuid) to authenticated;

comment on function public.set_default_blender_worker(uuid, text, uuid) is
  'Set or clear the default Blender worker for a project, or for one set of that project. A null worker id clears the default. Returns the stored id, or null.';

-- Claim: a targeted job is handed only to the worker whose sent id matches. A claim with no
-- id (p_claim_id null or empty) never takes a targeted job. Untargeted jobs as before.
drop function if exists public.claim_edit_render_kinds(text, text[], uuid);
drop function if exists public.claim_edit_render_kinds(text, text[], uuid, text);
create function public.claim_edit_render_kinds(
  p_worker text,
  p_kinds text[],
  p_owner uuid,
  p_claim_id text default null
) returns setof public.edit_renders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_claim text := nullif(btrim(coalesce(p_claim_id, '')), '');
begin
  if p_owner is null then
    return;
  end if;
  perform public.reap_stale_edit_renders(20);
  return query
  update public.edit_renders r
     set status = 'rendering', claimed_at = now(), heartbeat_at = now(), started_at = now(),
         worker_id = p_worker, last_worker_id = p_worker,
         attempts = r.attempts + 1, error = null
   where r.id = (
     select e.id from public.edit_renders e
      where e.status = 'queued'
        and e.job_kind = any (p_kinds)
        and e.user_id = p_owner
        and (
          e.target_worker_id is null
          or (v_claim is not null and e.target_worker_id = v_claim)
        )
      order by e.created_at
      for update skip locked
      limit 1)
  returning r.*;
end $$;

revoke all on function public.claim_edit_render_kinds(text, text[], uuid, text) from public, anon, authenticated;
grant execute on function public.claim_edit_render_kinds(text, text[], uuid, text) to service_role;

-- queue_set_build: optional target. Omitted, the trigger fills the set or project default.
drop function if exists public.queue_set_build(uuid, boolean);
drop function if exists public.queue_set_build(uuid, boolean, text);
create function public.queue_set_build(
  p_set_id uuid,
  p_preview boolean default true,
  p_target_worker_id text default null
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
  v_target text;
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
  v_target := public.normalize_blender_worker_id(p_target_worker_id);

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
      if (v_live.settings ->> 'plan_revision')::integer = v_revision
         and coalesce((v_live.settings ->> 'preview')::boolean, true) = v_preview then
        return v_live.id;
      end if;
      raise exception 'this set is already being built. Wait for that build to end, then build again.';
    end if;
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings, target_worker_id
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
    ),
    v_target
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

revoke all on function public.queue_set_build(uuid, boolean, text) from public, anon;
grant execute on function public.queue_set_build(uuid, boolean, text) to authenticated;

comment on function public.queue_set_build(uuid, boolean, text) is
  'Queue the $0 build of a built set at its current plan revision. Preview size by default. Optional target_worker_id pins the job to the worker whose claim sends that id; omitted, the set default then the project default is used. Carries the set id and plan revision, no path and no command. Returns the job id.';

-- queue_shot_guide: optional target.
drop function if exists public.queue_shot_guide(uuid);
drop function if exists public.queue_shot_guide(uuid, text);
create function public.queue_shot_guide(
  p_guide_id uuid,
  p_target_worker_id text default null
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
  v_target text;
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
  v_target := public.normalize_blender_worker_id(p_target_worker_id);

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
  if v_wanted is distinct from v_plan_revision::text then
    raise exception 'this guide was written for revision % of the set''s plan, and the plan is now at revision %. Save the guide for the plan as it is now, then queue it.', coalesce(v_wanted, 'none'), v_plan_revision;
  end if;

  if v_status in ('queued', 'rendering') then
    select r.id, r.settings into v_live
    from public.edit_renders r
    where r.id = v_last and r.user_id = v_uid and r.status in ('queued', 'rendering');
    if found then
      if (v_live.settings ->> 'spec_revision')::integer = v_revision then
        return v_live.id;
      end if;
      raise exception 'this guide is already being rendered. Wait for that render to end, then queue it again.';
    end if;
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings, target_worker_id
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
    ),
    v_target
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

revoke all on function public.queue_shot_guide(uuid, text) from public, anon;
grant execute on function public.queue_shot_guide(uuid, text) to authenticated;

comment on function public.queue_shot_guide(uuid, text) is
  'Queue the $0 render of a shot guide at its current spec revision. Optional target_worker_id pins the job to the worker whose claim sends that id; omitted, the set default then the project default is used. Returns the job id.';

-- queue_blender_job: optional target. Body is 20261209230000 unchanged apart from the new argument and column.
drop function if exists public.queue_blender_job(uuid, uuid, text, jsonb, jsonb);
drop function if exists public.queue_blender_job(uuid, uuid, text, jsonb, jsonb, text);
create function public.queue_blender_job(
  p_project_id uuid,
  p_shot_id uuid,
  p_method_id text,
  p_preflight jsonb,
  p_inputs jsonb,
  p_target_worker_id text default null
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_target text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a blender job';
  end if;
  if p_method_id is null or p_method_id !~ '^[a-z0-9-]{1,64}$' then
    raise exception 'method id is not a method name';
  end if;
  if p_method_id not in ('his-take-in-a-built-plate', 'meditate-crane') then
    raise exception 'method id is not a verified Blender method';
  end if;
  if p_inputs is not null and jsonb_typeof(p_inputs) <> 'object' then
    raise exception 'inputs must be an object';
  end if;
  if coalesce(p_inputs, '{}'::jsonb) ?| array['command', 'argv', 'shell', 'cmd'] then
    raise exception 'a job cannot carry a command';
  end if;
  if exists (
    select 1
    from jsonb_each_text(coalesce(p_inputs, '{}'::jsonb)) as field(key, value)
    where field.key in (
        'layers', 'model', 'passes', 'take_frames', 'placed_frames', 'homography', 'fold', 'fg_dir',
        'plate', 'clean', 'cards'
      )
      and field.value <> ''
      and field.value ~ '(^/|\.\.|[\r\n;|&`$])'
  ) then
    raise exception 'an input path has to stay under the Studio root';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  if p_shot_id is not null and not exists (
    select 1 from public.shots where id = p_shot_id and project_id = p_project_id and user_id = v_uid
  ) then
    raise exception 'shot not found';
  end if;
  v_target := public.normalize_blender_worker_id(p_target_worker_id);
  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings, target_worker_id
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', p_method_id,
      'shot_id', p_shot_id,
      'preflight', coalesce(p_preflight, '{}'::jsonb),
      'inputs', coalesce(p_inputs, '{}'::jsonb),
      'cost_usd', 0
    ),
    v_target
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb, text) to authenticated, service_role;

comment on function public.queue_blender_job(uuid, uuid, text, jsonb, jsonb, text) is
  'Queue a Blender job for the owner''s worker. Optional target_worker_id pins the job to the worker whose claim sends that id; omitted, the project default is used when one is set.';

-- queue_mask_in: optional target. Body is 20261222030000 unchanged apart from the new argument and column.
drop function if exists public.queue_mask_in(uuid, uuid, jsonb);
drop function if exists public.queue_mask_in(uuid, uuid, jsonb, text);
create function public.queue_mask_in(
  p_guide_id uuid,
  p_plate_asset_id uuid,
  p_options jsonb default '{}'::jsonb,
  p_target_worker_id text default null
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
  v_occluder jsonb;
  v_target text;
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
  v_target := public.normalize_blender_worker_id(p_target_worker_id);

  -- ---- the options, held to the bounds the edge function and the worker hold them to
  if jsonb_typeof(v_options) <> 'object' then
    raise exception 'the options have to be a JSON record';
  end if;
  if octet_length(v_options::text) > 16000 then
    raise exception 'the options are too large';
  end if;
  for v_key in select jsonb_object_keys(v_options) loop
    if v_key not in ('frame_map', 'take_frame_map', 'finish', 'matte_shapes', 'relight', 'match', 'occluder', 'note') then
      raise exception 'the options have no "%": they are frame_map, take_frame_map, finish, matte_shapes, relight, match, occluder and note', v_key;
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
      -- shadow_base carries his shadow up to his base where his base is not level in his take (0: off): the most
      -- rows, as a share of the width of his whole matte on that frame. It changes his shadow's factor under him.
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
        when 'shadow_base' then v_low := 0; v_high := 0.25;
        else
          raise exception 'finish has no "%": it has edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor, matte_ceiling, scene_gain_r, scene_gain_g, scene_gain_b, shadow, shadow_soft, sky_r, sky_g, sky_b, sky_amount, sky_reach, contact and shadow_base', v_key;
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

  -- ---- occluder: a grey matte of the plate, white where an object of the plate stands in front of him, made by the
  -- take-matte job run on the plate; its dilate (whole pixels, 0 to 6) and feather (0 to 8 pixels). Only when asked.
  if v_options ? 'occluder' and jsonb_typeof(v_options -> 'occluder') <> 'null' then
    v_occluder := v_options -> 'occluder';
    if jsonb_typeof(v_occluder) <> 'object' then
      raise exception 'occluder has to be a record: matte_asset_id, and optionally feather and dilate';
    end if;
    for v_key in select jsonb_object_keys(v_occluder) loop
      if v_key not in ('matte_asset_id', 'feather', 'dilate') then
        raise exception 'occluder has no "%": it has matte_asset_id, feather and dilate', v_key;
      end if;
    end loop;
    if coalesce(jsonb_typeof(v_occluder -> 'matte_asset_id'), 'null') <> 'string' then
      raise exception 'occluder.matte_asset_id has to be the id of a project asset: a grey matte video of the plate, white where the object in front of him is';
    end if;
    if (v_occluder ->> 'matte_asset_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'occluder.matte_asset_id has to be the id of a project asset: a grey matte video of the plate, white where the object in front of him is';
    end if;
    if lower(v_occluder ->> 'matte_asset_id') = lower(p_plate_asset_id::text) then
      raise exception 'occluder.matte_asset_id is the plate itself: the occluder is a matte made from the plate (the take-matte job run on the plate asset)';
    end if;
    if v_occluder ? 'feather' and jsonb_typeof(v_occluder -> 'feather') <> 'null' then
      if jsonb_typeof(v_occluder -> 'feather') <> 'number' then
        raise exception 'occluder.feather has to be a number from 0 to 8: the blur of the occluder''s edge in pixels of the guide''s frame';
      end if;
      if (v_occluder ->> 'feather')::numeric < 0 or (v_occluder ->> 'feather')::numeric > 8 then
        raise exception 'occluder.feather has to be a number from 0 to 8: the blur of the occluder''s edge in pixels of the guide''s frame';
      end if;
    end if;
    if v_occluder ? 'dilate' and jsonb_typeof(v_occluder -> 'dilate') <> 'null' then
      if jsonb_typeof(v_occluder -> 'dilate') <> 'number' then
        raise exception 'occluder.dilate has to be a whole number of pixels from 0 to 6: how far the occluder''s matte grows before it is feathered';
      end if;
      if (v_occluder ->> 'dilate')::numeric <> trunc((v_occluder ->> 'dilate')::numeric) or (v_occluder ->> 'dilate')::numeric < 0 or (v_occluder ->> 'dilate')::numeric > 6 then
        raise exception 'occluder.dilate has to be a whole number of pixels from 0 to 6: how far the occluder''s matte grows before it is feathered';
      end if;
    end if;
  end if;
  -- ---- end of occluder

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

  -- ---- occluder: its matte is a video asset of this user's, in the guide's project
  if v_occluder is not null then
    select a.asset_type into v_plate_type
    from public.project_assets a
    where a.id = (v_occluder ->> 'matte_asset_id')::uuid and a.user_id = v_uid and a.project_id = v_project;
    if not found then
      raise exception 'occluder.matte_asset_id was not found in this project: the occluder is the id of a grey matte video asset of the guide''s project, made from the plate';
    end if;
    if v_plate_type is null or v_plate_type not in ('reference_video', 'edited_clip', 'generated_clip') then
      raise exception 'occluder.matte_asset_id has to be a video asset of this project; this asset is %', coalesce(v_plate_type, 'of no type');
    end if;
  end if;
  -- ---- end of occluder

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
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings, target_worker_id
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
    ),
    v_target
  )
  returning id into v_job;

  update public.mask_ins set job_id = v_job, updated_at = now() where id = v_mask;
  return v_job;
end $$;

revoke all on function public.queue_mask_in(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.queue_mask_in(uuid, uuid, jsonb, text) to authenticated;

comment on function public.queue_mask_in(uuid, uuid, jsonb, text) is
  'Queue the $0 mask-in of a shot guide''s one take card over a plate (a video asset of the guide''s project), for the owner''s Studio worker: his real take on one flat card rendered through the guide''s camera and laid over the plate frame by frame, a silent clip, five stills and a report with the proof. Options: frame_map (index or nearest, for a plate that is not 24 frames a second), take_frame_map (index, for a take that is not 24 frames a second), finish (edge_colour, edge_tween, wrap, grain, grain_size, vignette, matte_floor and matte_ceiling, which firm the soft edge of his whole matte on every frame only when asked: 0 and 1 leave it as it came; scene_gain_r, scene_gain_g and scene_gain_b, which bring the plate to his white in linear light only when asked: 1 leaves it; shadow and shadow_soft, which lay his shadow on the plate from the guide''s set and its plan''s own sun only when asked: shadow 0 lays none; sky_r, sky_g, sky_b, sky_amount and sky_reach, which bring the plate''s sky toward a given colour only when asked: a colour shift on the plate, found by the sky''s own colour, that draws no clouds, sky_amount 0 leaves the sky as it is), matte_shapes (at most 8 hand-given polygons in pixels of his take''s picture that cut from his matte or add to it, before the card pass, on the guide frames each names; not tracked, his take''s colour pixels not changed, a test until the owner judges it), note. Makes the mask_ins row and the job; the job carries the mask-in id, no path and no command. Returns the job id. Only when a render asks: options.finish.contact lays a soft dark band on the plate directly under his lower outline (an outline rule); options.relight names two passes made from his take by a separate tool (a normal pass and a base colour pass, video assets of the project) and his own pixels are multiplied by a smooth light ratio measured from his take and the scene''s sun, before the card pass (nothing of him is generated and nothing is drawn); options.match takes every look number the render does not give from the set''s light record (built_sets.light_match, written by set_light_save) and is refused when the set has none. Each is a test until the owner judges it. Also only when a render asks, and only with a shadow: options.finish.shadow_base (0 to 0.25, 0 leaves his shadow as the pass drew it) carries his shadow up to his base where his base is not level in his take, in the picture, by at most that share of the width of his whole matte on that frame (arms included) in rows: under the lowest pixel of his matte in a column it lowers his shadow''s factor to the darkest level his shadow reaches under it, and it changes the factor at no pixel where his matte is 0.5 or more; in the written picture his soft edge and, with the light wrap on, the band inside his outline show the darker plate, as with his shadow itself, and the core of his matte (the proof) holds the card pass''s pixels. A test until the owner judges it. Also only when a render asks: options.occluder (matte_asset_id, a grey matte video asset of the project made from the plate by the take-matte job, white where an object of the plate stands in front of him; feather 0 to 8 pixels, default 1; dilate 0 to 6 whole pixels, default 0) lays the finished plate back over the finished frame through that matte (dilated, then feathered), after the outline finish and before the proof, so the object is drawn in front of him; it is paired with the plate by frame number and resized with it, a matte whose frame count differs from the plate''s stops the job, and the proof is taken where the matte is 0. It comes from a model''s matte of the plate: a test until the owner judges it.';


notify pgrst, 'reload schema';
