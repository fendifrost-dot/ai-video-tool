-- Class C architecture fixes for PR #680 (A1, A2, A4/A6 helpers).
-- Safe to re-apply: ALTER IF EXISTS / CREATE OR REPLACE.

-- A2: keep archives in Postgres for now (one live KHS row already exists), but
-- store TOAST externally and cap size to the browser assembler's 200 MiB limit.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'avt_production_archives' and column_name = 'archive_bytes'
  ) then
    execute 'alter table public.avt_production_archives alter column archive_bytes set storage external';
  end if;
end $$;

alter table public.avt_production_archives
  drop constraint if exists avt_production_archives_size_bytes_check;
alter table public.avt_production_archives
  add constraint avt_production_archives_size_bytes_check
  check (size_bytes > 0 and size_bytes <= 209715200);

-- A1 + A6: refuse wrong storage mimetype; file sources as edit (not generated).
create or replace function public.avt_file_archived_media_v1(p_project uuid, p_run uuid, p_name text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  f record;
  uid uuid := auth.uid();
  ext text;
  kind public.project_asset_type;
  bucket text;
  path text;
  result uuid;
  expected_mime text;
  actual_mime text;
begin
  if uid is null or not exists (select 1 from public.video_projects p where p.id = p_project and p.user_id = uid) then
    raise exception 'Project unavailable';
  end if;
  select * into strict f from public.avt_brand_file_status s where s.run_id = p_run and s.project_id = p_project and s.filename = p_name;
  if f.file_state = 'asset_record_matched' then
    return f.asset_id;
  end if;
  if f.file_state <> 'archived_only' then
    raise exception 'No archived media';
  end if;
  ext := lower(substring(p_name from '[.]([a-zA-Z0-9]+)$'));
  if f.file_role in ('master', 'alternate', 'source') and ext in ('mp4', 'mov', 'webm') then
    kind := case f.file_role when 'master' then 'edited_clip' when 'alternate' then 'social_cutdown' else 'generated_clip' end;
  elsif f.file_role = 'source' and ext in ('png', 'jpg', 'jpeg', 'webp') then
    kind := 'generated_still';
  elsif f.file_role in ('logo', 'derived_logo') and ext in ('pdf', 'png', 'jpg', 'jpeg', 'webp') then
    kind := 'reference_image';
  elsif f.file_role = 'audio' and ext in ('wav', 'mp3', 'm4a') then
    kind := 'sfx';
  elsif f.file_role = 'captions' and ext in ('srt', 'vtt') then
    kind := 'lyrics_doc';
  else
    raise exception 'Unsupported media role or format';
  end if;
  expected_mime := case ext
    when 'mp4' then 'video/mp4'
    when 'mov' then 'video/quicktime'
    when 'webm' then 'video/webm'
    when 'png' then 'image/png'
    when 'jpg' then 'image/jpeg'
    when 'jpeg' then 'image/jpeg'
    when 'webp' then 'image/webp'
    when 'pdf' then 'application/pdf'
    when 'wav' then 'audio/wav'
    when 'mp3' then 'audio/mpeg'
    when 'm4a' then 'audio/mp4'
    when 'srt' then 'application/x-subrip'
    when 'vtt' then 'text/vtt'
    else null
  end;
  bucket := case when kind in ('reference_image', 'lyrics_doc') then 'project-references' else 'project-clips' end;
  path := uid::text || '/' || p_project::text || '/brand/' || f.sha256 || '.' || ext;
  perform pg_advisory_xact_lock(hashtextextended(p_project::text || f.sha256, 0));
  select id into result from public.project_assets where project_id = p_project and user_id = uid and sha256 = f.sha256 and size_bytes = f.bytes limit 1;
  if result is not null then
    return result;
  end if;
  select lower(coalesce(o.metadata->>'mimetype', o.metadata->>'contentType', '')) into actual_mime
  from storage.objects o
  where o.bucket_id = bucket and o.name = path and o.owner_id = uid::text and (o.metadata->>'size')::bigint = f.bytes;
  if actual_mime is null then
    raise exception 'Stored media unavailable or incorrect size';
  end if;
  if expected_mime is null or actual_mime is distinct from expected_mime then
    raise exception 'Stored media has the wrong content type';
  end if;
  insert into public.project_assets(user_id, project_id, asset_type, file_url, origin, sha256, size_bytes, notes, metadata_json)
  values (
    uid,
    p_project,
    kind,
    path,
    'edit',
    f.sha256,
    f.bytes,
    p_name,
    jsonb_build_object(
      'brand_run', p_run,
      'original_filename', p_name,
      'role', f.file_role,
      'hash_source', 'archive_manifest',
      'hash_verified_by', 'client',
      'requires_review', true
    )
  )
  returning id into result;
  return result;
end;
$$;
revoke all on function public.avt_file_archived_media_v1(uuid, uuid, text) from public, anon;
grant execute on function public.avt_file_archived_media_v1(uuid, uuid, text) to authenticated;

-- A4 helper: only offer Save for roles+extensions the client and filer both accept.
create or replace view public.avt_brand_run_status with (security_invoker = true) as
select
  r.project_id,
  r.id as run_id,
  r.run_key,
  r.recorded_at,
  r.archive_id,
  count(*) as expected_count,
  count(*) filter (where s.file_state = 'asset_record_matched') as matched_count,
  count(*) filter (where s.file_state = 'archived_only') as archived_only_count,
  count(*) filter (where s.file_state = 'missing') as missing_count,
  coalesce(jsonb_agg(s.filename order by s.filename) filter (where s.file_state = 'missing'), '[]'::jsonb) as missing_files,
  coalesce(
    jsonb_agg(s.filename order by s.filename) filter (
      where s.file_state = 'archived_only'
        and (
          (s.file_role in ('master', 'alternate', 'source') and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('mp4', 'mov', 'webm'))
          or (s.file_role = 'source' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('png', 'jpg', 'jpeg', 'webp'))
          or (s.file_role in ('logo', 'derived_logo') and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('pdf', 'png', 'jpg', 'jpeg', 'webp'))
          or (s.file_role = 'audio' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('wav', 'mp3', 'm4a'))
          or (s.file_role = 'captions' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('srt', 'vtt'))
        )
    ),
    '[]'::jsonb
  ) as media_to_file,
  case
    when bool_or(s.file_state = 'missing') then 'incomplete'
    when bool_or(
      s.file_state = 'archived_only'
      and (
        (s.file_role in ('master', 'alternate', 'source') and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('mp4', 'mov', 'webm'))
        or (s.file_role = 'source' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('png', 'jpg', 'jpeg', 'webp'))
        or (s.file_role in ('logo', 'derived_logo') and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('pdf', 'png', 'jpg', 'jpeg', 'webp'))
        or (s.file_role = 'audio' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('wav', 'mp3', 'm4a'))
        or (s.file_role = 'captions' and lower(substring(s.filename from '[.]([a-zA-Z0-9]+)$')) in ('srt', 'vtt'))
      )
    ) then 'media_filing_pending'
    else 'records_matched'
  end as state
from public.avt_brand_runs r
join public.avt_brand_file_status s on s.run_id = r.id and s.project_id = r.project_id
group by r.id;
revoke all on public.avt_brand_run_status from public, anon, authenticated;
grant select on public.avt_brand_run_status to authenticated;

revoke all on public.avt_brand_file_status from public, anon, authenticated;
grant select on public.avt_brand_file_status to authenticated;
