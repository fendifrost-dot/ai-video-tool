-- Columns the live avt-mcp tools write, which 20261113120000_asset_store_extensions.sql
-- also adds and which were not on the database on 7 Dec 2026.
--
-- Without them PostgREST rejects the write before it runs:
--   avt_shot_list_save  -> project_assets.origin (and tags on the previous row)
--   avt_asset_tag       -> project_assets.tags
--   avt_edit_save       -> edit_sequences.locked, and the edit_clips lock / time-remap columns
--
-- Apply in the Lovable SQL editor on project qoyxgnkvjukovkrvdaiq.
-- Do not run this with the Supabase CLI. Idempotent. No row is updated or deleted.
-- No storage policy is created here.
--
-- Safe before or after 20261113120000: every column is ADD COLUMN IF NOT EXISTS,
-- and the two checks are dropped and re-added with the same definition.
-- 20261113120000 is still required for asset_licenses, the locked-delete guard,
-- the skill catalog, and mcp_write_events.
--
-- The notify reloads the PostgREST schema cache. Until that reload the tools
-- still answer "Could not find the column".

alter table public.project_assets add column if not exists tags text[] not null default '{}';
alter table public.project_assets add column if not exists origin text not null default 'generated';
alter table public.project_assets add column if not exists license_id uuid;

alter table public.project_assets drop constraint if exists project_assets_tags_check;
alter table public.project_assets add constraint project_assets_tags_check
  check (tags <@ array['locked', 'superseded', 'review', 'approved']::text[]);

alter table public.project_assets drop constraint if exists project_assets_origin_check;
alter table public.project_assets add constraint project_assets_origin_check
  check (origin in ('generated', 'camera', 'element', 'stock', 'edit'));

alter table public.edit_sequences add column if not exists locked boolean not null default false;

alter table public.edit_clips add column if not exists asset_version integer;
alter table public.edit_clips add column if not exists song_zero_offset_seconds double precision;
alter table public.edit_clips add column if not exists timeline_in_frame integer;
alter table public.edit_clips add column if not exists timeline_out_frame integer;
alter table public.edit_clips add column if not exists layer_stack jsonb not null default '[]'::jsonb;
alter table public.edit_clips add column if not exists grade jsonb not null default '{}'::jsonb;
alter table public.edit_clips add column if not exists locked boolean not null default false;
-- Existing cuts may already use speed. The flag defaults to allowing that.
alter table public.edit_clips add column if not exists time_remap_allowed boolean not null default true;

notify pgrst, 'reload schema';
