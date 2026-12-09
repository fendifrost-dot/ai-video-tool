-- Line a take up to the song as an AVT job. Class C (orchestration). Apply in Lovable's SQL editor on
-- project qoyxgnkvjukovkrvdaiq, after the PR is merged. Not with the Supabase CLI.
--
-- Why (Fendi, 9 Dec 2026: build through AVT): the takes are in the AVT project now, and the measurement
-- existed only as scripts/performance-sync.mjs run by hand on files beside the project. This function
-- queues that same measurement as a job for the owner's Studio worker. The worker gets the two files from
-- AVT Storage (signed by edit-render-worker-api at the claim), checks each against the sha256 on its row,
-- measures, and the API writes one performance_syncs row. $0. Nothing here is a camera move or a picture.
--
-- The job carries two asset ids and no path, command or number. Both assets must be the caller's and in
-- the caller's project. A take already queued or running is not queued twice.
--
-- Rollback: drop function public.queue_take_sync(uuid, uuid, uuid);

create or replace function public.queue_take_sync(
  p_project_id uuid,
  p_take_asset_id uuid,
  p_song_asset_id uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_take_type text;
  v_song_type text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot queue a take sync';
  end if;
  if p_project_id is null or p_take_asset_id is null or p_song_asset_id is null then
    raise exception 'project, take and song are all required';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  select a.asset_type::text into v_take_type
  from public.project_assets a
  where a.id = p_take_asset_id and a.project_id = p_project_id and a.user_id = v_uid;
  if v_take_type is null then
    raise exception 'take not found in this project';
  end if;
  if v_take_type not in ('reference_video', 'edited_clip', 'generated_clip') then
    raise exception 'the take has to be a video asset, not %', v_take_type;
  end if;
  select a.asset_type::text into v_song_type
  from public.project_assets a
  where a.id = p_song_asset_id and a.project_id = p_project_id and a.user_id = v_uid;
  if v_song_type is null then
    raise exception 'song not found in this project';
  end if;
  if v_song_type <> 'audio' then
    raise exception 'the song has to be an audio asset, not %', v_song_type;
  end if;

  select r.id into v_id
  from public.edit_renders r
  where r.user_id = v_uid
    and r.project_id = p_project_id
    and r.job_kind = 'blender'
    and r.status in ('queued', 'rendering')
    and r.settings->>'method_id' = 'take-song-sync'
    and r.settings->>'take_asset_id' = p_take_asset_id::text
    and r.settings->>'song_asset_id' = p_song_asset_id::text
  order by r.created_at desc
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.edit_renders (
    user_id, project_id, sequence_id, job_kind, kind, status, plan, cost_usd, settings
  ) values (
    v_uid, p_project_id, null, 'blender', 'job', 'queued',
    jsonb_build_object('costUsd', 0),
    0,
    jsonb_build_object(
      'method_id', 'take-song-sync',
      'shot_id', null,
      'take_asset_id', p_take_asset_id,
      'song_asset_id', p_song_asset_id,
      'inputs', '{}'::jsonb,
      'cost_usd', 0
    )
  )
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.queue_take_sync(uuid, uuid, uuid) from public, anon;
grant execute on function public.queue_take_sync(uuid, uuid, uuid) to authenticated;

comment on function public.queue_take_sync(uuid, uuid, uuid) is
  'Queue the $0 measurement of where one take sits on the song, for the owner''s Studio worker. Carries two asset ids, no path and no command.';

notify pgrst, 'reload schema';
