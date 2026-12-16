-- Disposable Postgres only. Supabase-shaped stubs + minimal tables the brand
-- delivery migrations need. Not for any live database.
-- Used with: stubs.sql (or this file alone) then the three brand migrations,
-- then scripts/db/brand-delivery-rls.sql.

\set ON_ERROR_STOP 1

\i scripts/db/stubs.sql

do $$ begin
  if not exists (select 1 from pg_type where typname = 'project_asset_type') then
    create type public.project_asset_type as enum (
      'reference_image', 'reference_video', 'generated_still', 'generated_clip', 'edited_clip',
      'social_cutdown', 'thumbnail', 'lut', 'overlay', 'sfx', 'ae_asset', 'premiere_export',
      'lyrics_doc', 'other'
    );
  end if;
  if not exists (select 1 from pg_type where typname = 'approval_status') then
    create type public.approval_status as enum ('pending', 'approved', 'rejected', 'archived');
  end if;
end $$;

create table if not exists public.video_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  title text not null
);
alter table public.video_projects enable row level security;
drop policy if exists vp_own on public.video_projects;
create policy vp_own on public.video_projects for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.project_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  project_id uuid not null references public.video_projects (id),
  asset_type public.project_asset_type not null,
  file_url text not null,
  origin text,
  sha256 text,
  size_bytes bigint,
  notes text,
  metadata_json jsonb,
  approval_status public.approval_status default 'pending'
);
alter table public.project_assets enable row level security;
drop policy if exists pa_own on public.project_assets;
create policy pa_own on public.project_assets for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table storage.objects add column if not exists owner_id text;

grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
