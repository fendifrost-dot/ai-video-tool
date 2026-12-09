-- A 3D subject: the depth of one performer, measured once per video from his takes, as an AVT job.
-- Class C (storage, orchestration). Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq, after the PR
-- is merged. Not with the Supabase CLI.
--
-- Why (Fendi, 9 Dec 2026: build through AVT): a shot that moves the camera past him needs to know how far each
-- height of him reaches toward the camera and away from it. That is a property of him, not of one shot, so it is
-- measured once and kept: 96 numbers for his front, 96 for his back, and a report of how each take was read.
-- The Studio worker measures it from one FRONT take (the take the shots use) and 1 to 6 other VIEW takes, all
-- already lined up to the song (performance_syncs), so the same instant can be found in every take. $0. Nothing
-- here generates a picture, and nothing here changes a take, a shot or a cut.
--
-- The job carries asset ids and no path, command or number. Every asset must be the caller's and in the caller's
-- project. A client can read and delete its own subjects and cannot write one: a row is made only by
-- queue_subject_3d_build below, and filled in only by edit-render-worker-api (service role) from a result it
-- range-checks. The same front and views already queued or building are not queued twice.
--
-- Rollback:
--   drop function public.queue_subject_3d_build(uuid, text, uuid, uuid[]);
--   drop table public.subjects_3d;

create table if not exists public.subjects_3d (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  status text not null default 'queued' check (status in ('queued', 'building', 'ready', 'failed')),
  front_asset_id uuid not null,
  view_asset_ids uuid[] not null default '{}',
  -- the edit_renders row that builds it
  build_render_id uuid,
  -- { front: 96 numbers, back: 96 numbers }, set when the build is accepted
  profile jsonb,
  report jsonb,
  -- the report sheet, a project asset
  report_asset_id uuid,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subjects_3d_project_created_idx on public.subjects_3d (project_id, created_at desc);

alter table public.subjects_3d enable row level security;

drop policy if exists "Owners read own subjects_3d" on public.subjects_3d;
create policy "Owners read own subjects_3d"
  on public.subjects_3d for select
  using (user_id = auth.uid());

drop policy if exists "Owners delete own subjects_3d" on public.subjects_3d;
create policy "Owners delete own subjects_3d"
  on public.subjects_3d for delete
  using (user_id = auth.uid());

-- No insert or update policy, and no insert or update grant: a signed-in client cannot write a profile.
revoke all on table public.subjects_3d from anon, authenticated;
grant select, delete on table public.subjects_3d to authenticated;
-- the worker API fills the row in with the service role; said outright, not left to default privileges
grant all on table public.subjects_3d to service_role;

comment on table public.subjects_3d is
  'A 3D subject: how far each height of one performer reaches forward and back (profile: 96 numbers front, 96 back), measured once per video from his takes by the owner''s Studio worker. Written only by queue_subject_3d_build and by edit-render-worker-api.';

create or replace function public.queue_subject_3d_build(
  p_project_id uuid,
  p_name text,
  p_front_asset_id uuid,
  p_view_asset_ids uuid[]
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_views integer := coalesce(cardinality(p_view_asset_ids), 0);
  v_all uuid[];
  v_front_type text;
  v_found integer;
  v_synced integer;
  v_subject uuid;
  v_job uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a 3D subject build';
  end if;
  if p_project_id is null or p_front_asset_id is null then
    raise exception 'project and front take are both required';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'the name has to be 1 to 80 characters';
  end if;
  if v_views < 1 or v_views > 6 or array_ndims(p_view_asset_ids) <> 1 then
    raise exception 'name 1 to 6 other views of him, not %', v_views;
  end if;
  if array_position(p_view_asset_ids, null) is not null then
    raise exception 'a view is missing its asset id';
  end if;
  if p_front_asset_id = any (p_view_asset_ids) then
    raise exception 'the front take cannot also be one of the views';
  end if;
  if (select count(distinct v) from unnest(p_view_asset_ids) v) <> v_views then
    raise exception 'the same take is named twice in the views';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;

  select a.asset_type::text into v_front_type
  from public.project_assets a
  where a.id = p_front_asset_id and a.project_id = p_project_id and a.user_id = v_uid;
  if v_front_type is null then
    raise exception 'front take not found in this project';
  end if;
  if v_front_type not in ('reference_video', 'edited_clip', 'generated_clip') then
    raise exception 'the front take has to be a video asset, not %', v_front_type;
  end if;
  select count(*) into v_found
  from public.project_assets a
  where a.id = any (p_view_asset_ids) and a.project_id = p_project_id and a.user_id = v_uid;
  if v_found <> v_views then
    raise exception '% of the views were not found in this project', v_views - v_found;
  end if;
  select count(*) into v_found
  from public.project_assets a
  where a.id = any (p_view_asset_ids) and a.project_id = p_project_id and a.user_id = v_uid
    and a.asset_type::text in ('reference_video', 'edited_clip', 'generated_clip');
  if v_found <> v_views then
    raise exception 'every view has to be a video asset; % of them are not', v_views - v_found;
  end if;

  -- the same instant has to be found in every take, and that is what a sync is
  v_all := array_prepend(p_front_asset_id, p_view_asset_ids);
  select count(distinct s.performance_asset_id) into v_synced
  from public.performance_syncs s
  where s.project_id = p_project_id and s.performance_asset_id = any (v_all)
    and s.status::text <> 'rejected';
  if v_synced <> v_views + 1 then
    raise exception '% of the takes are not lined up to the song yet. Line each take up on Setup first.', v_views + 1 - v_synced;
  end if;

  -- two calls at the same moment are answered one after the other, so the second one finds the first one's row
  perform pg_advisory_xact_lock(hashtextextended('queue_subject_3d_build:' || p_project_id::text, 0));

  -- a subject whose job has ended without finishing it (cancelled, or the worker stopped three times) is not
  -- "building" any more: it is marked failed here, so it neither blocks nor answers for a new build
  update public.subjects_3d s
     set status = 'failed',
         error = coalesce(s.error, 'the build job ended before the subject was finished'),
         updated_at = now()
   where s.user_id = v_uid
     and s.project_id = p_project_id
     and s.status in ('queued', 'building')
     and not exists (
       select 1 from public.edit_renders r
        where r.id = s.build_render_id and r.status in ('queued', 'rendering')
     );

  select s.id into v_subject
  from public.subjects_3d s
  where s.user_id = v_uid
    and s.project_id = p_project_id
    and s.status in ('queued', 'building')
    and s.front_asset_id = p_front_asset_id
    and s.view_asset_ids @> p_view_asset_ids
    and s.view_asset_ids <@ p_view_asset_ids
  order by s.created_at desc
  limit 1;
  if v_subject is not null then
    return v_subject;
  end if;

  insert into public.subjects_3d (user_id, project_id, name, status, front_asset_id, view_asset_ids)
  values (v_uid, p_project_id, v_name, 'queued', p_front_asset_id, p_view_asset_ids)
  returning id into v_subject;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'subject-3d-build',
      'shot_id', null,
      'subject_id', v_subject,
      'front_asset_id', p_front_asset_id,
      'view_asset_ids', to_jsonb(p_view_asset_ids::text[]),
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_job;

  update public.subjects_3d set build_render_id = v_job where id = v_subject;
  return v_subject;
end $$;

revoke all on function public.queue_subject_3d_build(uuid, text, uuid, uuid[]) from public, anon;
grant execute on function public.queue_subject_3d_build(uuid, text, uuid, uuid[]) to authenticated;

comment on function public.queue_subject_3d_build(uuid, text, uuid, uuid[]) is
  'Queue the $0 build of a 3D subject (his depth at each height) from one front take and 1 to 6 other views, for the owner''s Studio worker. Every take must already be lined up to the song. Carries asset ids, no path and no command. Returns the subject id.';

notify pgrst, 'reload schema';
