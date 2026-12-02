-- SEC-4 / RISK-001: drop the *_open_test and single_tenant_* policies on every remaining table and bucket.
-- Owner-scoped policies already exist on every table and private bucket and stay untouched.

-- Refuse to run if a table would be left with no owner policy (provider_capabilities is handled below).
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                    and (p.policyname = c.relname || '_open_test' or p.policyname = 'single_tenant_all'))
       and c.relname <> 'provider_capabilities'
       and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                        and p.policyname <> c.relname || '_open_test' and p.policyname <> 'single_tenant_all'
                        and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%auth.uid()%')
  loop
    raise exception 'SEC-4: table % has no owner-scoped policy; dropping its open policies would lock it', t;
  end loop;
end $$;

-- 1. Tables
do $$
declare t text;
begin
  foreach t in array array[
    'artist_assets','clip_reviews','collection_products','collections','export_packages','generation_feasibility',
    'manufacturing_packages','product_assets','product_variants','product_wardrobe_links','products','project_assets',
    'project_location_picks','project_look_picks','project_prop_picks','prompt_templates','prompts',
    'provider_capabilities','provider_jobs','shots','song_analyses','storyboard_nodes','storyboards','style_profiles',
    'tech_packs','timeline_events','timeline_items','timeline_manifests','timeline_versions','video_projects']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_open_test', t);
    execute format('drop policy if exists %I on public.%I', 'single_tenant_all', t);
  end loop;
end $$;

-- provider_capabilities is a reference list: read-only for real (non-anonymous) accounts, written by the service role.
drop policy if exists "provider_capabilities readable by anyone signed in" on public.provider_capabilities;
drop policy if exists "provider_capabilities_read_signed_in" on public.provider_capabilities;
create policy "provider_capabilities_read_signed_in" on public.provider_capabilities
  for select to authenticated
  using ((select auth.uid()) is not null and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

-- 2. Backup table: locked (RLS on, no policies, no client grants). Service role only.
alter table public.identity_consolidation_backup_20260806 enable row level security;
revoke all on public.identity_consolidation_backup_20260806 from anon, authenticated;

-- 3. Buckets
do $$
declare p text;
begin
  foreach p in array array[
    'artist-assets_open_test','location-refs_open_test','look-composites_open_test','product-assets_open_test',
    'project-audio_open_test','project-clips_open_test','project-exports_open_test','style-references_open_test',
    'training-zips_open_test','wardrobe-refs_open_test','single_tenant_storage',
    'look_composites_anon_select','look_composites_anon_insert','look_composites_anon_update','look_composites_anon_delete',
    'style_references_anon_insert','style_references_anon_update','style_references_anon_delete',
    'style_references_insert_anon','style_references_update_anon','style_references_delete_anon',
    'training_zips_anon_insert','training_zips_anon_update','training_zips_anon_delete']
  loop
    execute format('drop policy if exists %I on storage.objects', p);
  end loop;
end $$;

-- style-references and training-zips are keyed <artistId>/...: writes only into an artist the caller owns.
drop policy if exists "style-references_insert_artist_owner" on storage.objects;
drop policy if exists "style-references_update_artist_owner" on storage.objects;
drop policy if exists "style-references_delete_artist_owner" on storage.objects;
drop policy if exists "training-zips_insert_artist_owner" on storage.objects;
drop policy if exists "training-zips_update_artist_owner" on storage.objects;
drop policy if exists "training-zips_delete_artist_owner" on storage.objects;

create policy "style-references_insert_artist_owner" on storage.objects for insert to authenticated
  with check (bucket_id = 'style-references' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));
create policy "style-references_update_artist_owner" on storage.objects for update to authenticated
  using (bucket_id = 'style-references' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())))
  with check (bucket_id = 'style-references' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));
create policy "style-references_delete_artist_owner" on storage.objects for delete to authenticated
  using (bucket_id = 'style-references' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));

create policy "training-zips_insert_artist_owner" on storage.objects for insert to authenticated
  with check (bucket_id = 'training-zips' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));
create policy "training-zips_update_artist_owner" on storage.objects for update to authenticated
  using (bucket_id = 'training-zips' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())))
  with check (bucket_id = 'training-zips' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));
create policy "training-zips_delete_artist_owner" on storage.objects for delete to authenticated
  using (bucket_id = 'training-zips' and (storage.foldername(name))[1] in
    (select a.id::text from public.artists a where a.user_id = (select auth.uid())));

-- Legacy folders: the owner keeps read + delete on <formerAnonUid>/<uuid>/ prefixes, through the locked grants
-- table and function introduced for project-references (20261012210000).
do $$
declare b text;
begin
  foreach b in array array['artist-assets','look-composites','product-assets','project-clips','project-exports','wardrobe-refs']
  loop
    execute format('drop policy if exists %I on storage.objects', b || '_select_legacy_grant');
    execute format('drop policy if exists %I on storage.objects', b || '_delete_legacy_grant');
    execute format('create policy %I on storage.objects for select to authenticated using (bucket_id = %L and public.storage_legacy_folder_access(bucket_id, name))', b || '_select_legacy_grant', b);
    execute format('create policy %I on storage.objects for delete to authenticated using (bucket_id = %L and public.storage_legacy_folder_access(bucket_id, name))', b || '_delete_legacy_grant', b);
  end loop;
end $$;

-- Grants: only folders whose first segment is one of the owner's former anonymous sessions, as recorded by the
-- 2026-08-06 identity consolidation. The owner is fixed here, not read from an editable table.
insert into public.storage_legacy_folder_grants (bucket_id, folder_uid, project_id, user_id, reason)
select distinct o.bucket_id, (storage.foldername(o.name))[1]::uuid, (storage.foldername(o.name))[2]::uuid,
       '3ca10935-8c3d-4479-9a0c-8bfe8050840c'::uuid,
       'SEC-4: owner''s former anonymous-session folder (identity consolidation 2026-08-06)'
from storage.objects o
where o.bucket_id in ('artist-assets','look-composites','product-assets','project-clips','project-exports','wardrobe-refs')
  and (storage.foldername(o.name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and (storage.foldername(o.name))[1] in (
    select distinct b.old_user_id::text from public.identity_consolidation_backup_20260806 b
     where b.new_user_id = '3ca10935-8c3d-4479-9a0c-8bfe8050840c'::uuid)
on conflict do nothing;
