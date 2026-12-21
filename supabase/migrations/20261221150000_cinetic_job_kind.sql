-- cinetic runs on the edit-render worker: kinetic titles and a pace review. $0.
-- Apply in Lovable's SQL editor. Do not run this with the Supabase CLI.

alter table public.edit_renders drop constraint if exists edit_renders_job_kind_check;
alter table public.edit_renders add constraint edit_renders_job_kind_check
  check (job_kind in ('edit', 'vfx', 'qc', 'blender', 'beat_cut', 'putback', 'lens_look', 'cinetic'));

drop policy if exists edit_renders_owner on public.edit_renders;
create policy edit_renders_owner on public.edit_renders
  for all to authenticated
  using (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind in ('blender', 'vfx', 'beat_cut', 'qc', 'lens_look', 'cinetic')
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  )
  with check (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind in ('blender', 'vfx', 'beat_cut', 'qc', 'lens_look', 'cinetic')
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  );
