-- A long Blender preview must not be reaped while it is still rendering.
-- Class C. APPLY ONLY IN LOVABLE'S SQL EDITOR on project qoyxgnkvjukovkrvdaiq.
-- Do not run this with the Supabase CLI. Do not open a Supabase dashboard.
--
-- heartbeat_at is refreshed by the worker about every 30 seconds.
-- The reaper uses that, and falls back to claimed_at when a worker has not
-- heartbeated yet. On reap it remembers last_worker_id so that worker can
-- still file the clip if nobody else has claimed the job.
--
-- Job 19da2f19 attempt 2 was the reaper's retry of a preview whose finished
-- clip was rejected. It is cancelled here if it is still running or queued.
--
-- Rollback: drop the two columns. Re-apply reap_stale_edit_renders and the
-- two claim functions from 20261120100000_putback_job_kind.sql.

alter table public.edit_renders add column if not exists heartbeat_at timestamptz;
alter table public.edit_renders add column if not exists last_worker_id text;

create or replace function public.reap_stale_edit_renders(p_minutes integer default 20)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare n integer;
begin
  with stale as (
    select id, attempts, worker_id from public.edit_renders
    where status = 'rendering'
      and coalesce(heartbeat_at, claimed_at) < now() - make_interval(mins => p_minutes)
    for update skip locked
  )
  update public.edit_renders r
     set last_worker_id = s.worker_id,
         status = case when s.attempts < 3 then 'queued' else 'failed' end,
         error = case when s.attempts < 3 then 'reaped: worker stopped mid-render; retrying'
                      else 'reaped: worker stopped mid-render 3 times' end,
         worker_id = null,
         claimed_at = null,
         heartbeat_at = null,
         finished_at = case when s.attempts < 3 then null else now() end
    from stale s where r.id = s.id;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.claim_edit_render(p_worker text)
returns setof public.edit_renders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.reap_stale_edit_renders(20);
  return query
  update public.edit_renders r
     set status = 'rendering', claimed_at = now(), heartbeat_at = now(), started_at = now(),
         worker_id = p_worker, last_worker_id = p_worker,
         attempts = r.attempts + 1, error = null
   where r.id = (
     select e.id from public.edit_renders e
      where e.status = 'queued'
        and e.job_kind = 'edit'
        and e.user_id in (select w.owner_user_id from public.edit_render_workers w
                           where w.revoked_at is null and w.owner_user_id is not null)
      order by e.created_at
      for update skip locked
      limit 1)
  returning r.*;
end $$;

create or replace function public.claim_edit_render_kinds(p_worker text, p_kinds text[], p_owner uuid)
returns setof public.edit_renders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
      order by e.created_at
      for update skip locked
      limit 1)
  returning r.*;
end $$;

revoke all on function public.reap_stale_edit_renders(integer) from public, anon, authenticated;
revoke all on function public.claim_edit_render(text) from public, anon, authenticated;
revoke all on function public.claim_edit_render_kinds(text, text[], uuid) from public, anon, authenticated;
grant execute on function public.reap_stale_edit_renders(integer) to service_role;
grant execute on function public.claim_edit_render(text) to service_role;
grant execute on function public.claim_edit_render_kinds(text, text[], uuid) to service_role;

update public.edit_renders
set status = 'cancelled',
    error = 'cancelled: attempt 2 was the reaper retry of a preview whose finished clip was rejected',
    worker_id = null,
    finished_at = coalesce(finished_at, now())
where id = '19da2f19-52db-40c0-9a71-68acea0580e5'
  and status in ('queued', 'rendering');
