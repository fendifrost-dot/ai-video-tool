
create table if not exists public.avt_production_archives (
 id uuid primary key default gen_random_uuid(), project_id uuid not null references public.video_projects(id) on delete cascade,
 filename text not null, sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'), size_bytes bigint not null check(size_bytes>0), 
 manifest jsonb not null, provider_job_id text, provider_credits numeric check(provider_credits>=0), 
 archive_bytes bytea not null, verified_at timestamptz not null default now(),
 unique(project_id,sha256),unique(project_id,provider_job_id),
 check(octet_length(archive_bytes)=size_bytes and encode(pg_catalog.sha256(archive_bytes),'hex')=sha256));
alter table public.avt_production_archives enable row level security;
revoke all on public.avt_production_archives from public,anon,authenticated;
grant select(id,project_id,filename,sha256,size_bytes,manifest,provider_job_id,provider_credits,verified_at) on public.avt_production_archives to authenticated;
drop policy if exists owner_reads_archive on public.avt_production_archives;
create policy owner_reads_archive on public.avt_production_archives for select to authenticated using (exists(select 1 from public.video_projects p where p.id=project_id and p.user_id=auth.uid()));


create table if not exists public.avt_brand_runs (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.video_projects(id) on delete cascade,
 run_key text not null check(length(trim(run_key)) between 1 and 160),
 brief jsonb not null check(jsonb_typeof(brief)='object'),
 expected_files jsonb not null check(jsonb_typeof(expected_files)='array' and jsonb_array_length(expected_files) between 1 and 500),
 archive_id uuid references public.avt_production_archives(id) on delete set null,
 recorded_at timestamptz not null default now(), unique(project_id,run_key)
);
alter table public.avt_brand_runs enable row level security;
revoke all on public.avt_brand_runs from public,anon,authenticated;
grant select on public.avt_brand_runs to authenticated;
drop policy if exists read_own_runs on public.avt_brand_runs;
create policy read_own_runs on public.avt_brand_runs for select to authenticated using(exists(select 1 from public.video_projects p where p.id=avt_brand_runs.project_id and p.user_id=auth.uid()));
create or replace function public.avt_register_brand_run(p_project_id uuid,p_run_key text,p_brief jsonb,p_files jsonb,p_archive_id uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid; item jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.video_projects where id=p_project_id and user_id=auth.uid()) then raise exception 'Project unavailable'; end if;
 if p_archive_id is not null and not exists(select 1 from public.avt_production_archives where id=p_archive_id and project_id=p_project_id) then raise exception 'Archive unavailable'; end if;
 if p_files is null or jsonb_typeof(p_files)<>'array' or jsonb_array_length(p_files) not between 1 and 500 then raise exception 'Missing file manifest'; end if;
 for item in select value from jsonb_array_elements(p_files) loop
 if coalesce(item->>'role','') not in ('master','source','logo','derived_logo','audio','captions','reference_only','log','support','alternate','rehearsal') or coalesce(item->>'sha256','') !~ '^[0-9a-f]{64}$' or coalesce(item->>'bytes','') !~ '^[1-9][0-9]{0,15}$' or coalesce(trim(item->>'name'),'')='' or item->>'name' ~ '(^/|(^|/)\.\.(/|$))' then raise exception 'Invalid file manifest entry'; end if;
 end loop;
 if not exists(select 1 from jsonb_array_elements(p_files) f where f->>'role'='master') or (select count(distinct f->>'name') from jsonb_array_elements(p_files) f)<>jsonb_array_length(p_files) then raise exception 'Expected a master and unique filenames'; end if;
 insert into public.avt_brand_runs(project_id,run_key,brief,expected_files,archive_id) values(p_project_id,p_run_key,p_brief,p_files,p_archive_id) on conflict(project_id,run_key) do nothing;
 select id into rid from public.avt_brand_runs where project_id=p_project_id and run_key=p_run_key and brief=p_brief and expected_files=p_files and archive_id is not distinct from p_archive_id;
 if rid is null then raise exception 'Run already recorded with different data. Use a new revision.'; end if;
 return rid;
end $$;
revoke all on function public.avt_register_brand_run(uuid,text,jsonb,jsonb,uuid) from public,anon;
grant execute on function public.avt_register_brand_run(uuid,text,jsonb,jsonb,uuid) to authenticated;
create or replace view public.avt_brand_file_status with (security_invoker=true) as
select r.project_id,r.id run_id,r.run_key, f->>'name' filename,f->>'role' file_role,f->>'sha256' sha256,(f->>'bytes')::bigint bytes,
 a.id asset_id, a.approval_status, 
 case when a.id is not null then 'asset_record_matched'
 when ar.id is not null and ar.manifest @> jsonb_build_array(f - 'role') then 'archived_only'
 else 'missing' end as file_state
 from public.avt_brand_runs r cross join lateral jsonb_array_elements(r.expected_files) f
 left join public.avt_production_archives ar on ar.id=r.archive_id and ar.project_id=r.project_id
 left join lateral(select pa.id,pa.approval_status from public.project_assets pa where pa.project_id=r.project_id and pa.sha256=f->>'sha256' and pa.size_bytes=(f->>'bytes')::bigint order by pa.id limit 1) a on true;
revoke all on public.avt_brand_file_status from public,anon;
grant select on public.avt_brand_file_status to authenticated;


create or replace function public.avt_read_production_archive(p_project_id uuid,p_archive_id uuid,p_offset bigint,p_length integer default 196608)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or p_offset is null or p_offset<0 or p_length is null or p_length not between 1 and 524288 then raise exception 'Invalid archive request'; end if;
 select jsonb_build_object('filename',a.filename,'offset',p_offset,'size_bytes',a.size_bytes,'sha256',a.sha256,'data_base64',encode(substring(a.archive_bytes from (p_offset+1)::int for p_length),'base64')) into result from public.avt_production_archives a join public.video_projects p on p.id=a.project_id where a.id=p_archive_id and p.id=p_project_id and p.user_id=auth.uid() and p_offset<a.size_bytes;
 if result is null then raise exception 'Archive unavailable'; end if;
 return result;
end $$;
revoke all on function public.avt_read_production_archive(uuid,uuid,bigint,integer) from public,anon;
grant execute on function public.avt_read_production_archive(uuid,uuid,bigint,integer) to authenticated;
create or replace view public.avt_brand_run_status with (security_invoker=true) as
select r.project_id,r.id run_id,r.run_key,r.recorded_at,r.archive_id,
count(*) as expected_count,count(*) filter(where s.file_state='asset_record_matched') as matched_count,
count(*) filter(where s.file_state='archived_only') as archived_only_count,
count(*) filter(where s.file_state='missing') as missing_count,
coalesce(jsonb_agg(s.filename order by s.filename) filter(where s.file_state='missing'),'[]'::jsonb) as missing_files,
coalesce(jsonb_agg(s.filename order by s.filename) filter(where s.file_state='archived_only' and s.file_role in ('source','master','logo','derived_logo','audio','captions','alternate')),'[]'::jsonb) as media_to_file,
case when bool_or(s.file_state='missing') then 'incomplete'
when bool_or(s.file_state='archived_only' and s.file_role in ('source','master','logo','derived_logo','audio','captions','alternate')) then 'media_filing_pending'
else 'records_matched' end as state
from public.avt_brand_runs r join public.avt_brand_file_status s on s.run_id=r.id and s.project_id=r.project_id group by r.id;
revoke all on public.avt_brand_run_status from public,anon;
grant select on public.avt_brand_run_status to authenticated;


create or replace function public.avt_brand_plan_v1(p_spec jsonb)
returns jsonb language plpgsql immutable security invoker set search_path='' as $$
declare
  shot jsonb; deliverable jsonb; last_frame int:=0; seq int:=0;
  steps jsonb:='[]'; outspec jsonb:='[]'; names text[]:='{}'; tasks text[]; duration int; fps numeric;
begin
 if jsonb_typeof(p_spec) is distinct from 'object' or coalesce(trim(p_spec->>'brand'),'')='' or coalesce(trim(p_spec->>'brief'),'')='' then raise exception 'Supply the brand and creative brief'; end if;
 if coalesce(p_spec->>'fps','') !~ '^[0-9]{1,3}([.][0-9]{1,6})?$' or coalesce(p_spec->>'frames','') !~ '^[1-9][0-9]{0,7}$' then raise exception 'Supply fps and total frames'; end if;
 duration:=(p_spec->>'frames')::int; fps:=(p_spec->>'fps')::numeric;
 if fps<=0 then raise exception 'Invalid frame rate'; end if;
 if jsonb_typeof(p_spec->'shots') is distinct from 'array' or jsonb_typeof(p_spec->'deliverables') is distinct from 'array' then raise exception 'Supply ordered shots and deliverables'; end if;
 for shot in select value from jsonb_array_elements(p_spec->'shots') loop
  seq:=seq+1;
  if coalesce(shot->>'start','') !~ '^[0-9]{1,8}$' or coalesce(shot->>'end','') !~ '^[0-9]{1,8}$' or coalesce(trim(shot->>'direction'),'')='' then raise exception 'Missing frame range or direction at shot %',seq; end if;
  if (shot->>'start')::int<>last_frame or (shot->>'end')::int<=last_frame then raise exception 'Gap, overlap or empty range at shot %',seq; end if;
  last_frame:=(shot->>'end')::int;
  if coalesce(shot->>'source','') not in ('generate','supplied','composite','graphic') then raise exception 'Select shot source %',seq; end if;
  tasks:=array['review_reference_rights','resolve_verified_method','confirm_storyboard_and_style'];
  if shot->>'source'='generate' then tasks:=tasks||array['confirm_budget','generate_plate']; else tasks:=tasks||array['check_source']; end if;
  if shot ? 'logo' then
    if coalesce(shot->>'logo','') not in ('tracked','static','none') then raise exception 'Invalid logo placement'; end if;
    if shot->>'logo'<>'none' then tasks:=tasks||array['check_logo_usage','verify_original_artwork'];
    if shot->>'logo'='tracked' then tasks:=tasks||array['track_surface','check_occlusion']; end if;
    tasks:=tasks||array['composite_artwork','compare_logo_frames']; end if;
  end if;
  tasks:=tasks||array['inspect_motion_and_continuity','save_usable_ranges'];
  steps:=steps||jsonb_build_array(jsonb_build_object('shot',seq,'spec',shot,'steps',tasks));
 end loop;
 if last_frame<>duration then raise exception 'Shots must cover the full running time'; end if;
 for deliverable in select value from jsonb_array_elements(p_spec->'deliverables') loop
  if coalesce(trim(deliverable->>'name'),'')='' or lower(trim(deliverable->>'name'))=any(names) or coalesce(deliverable->>'width','') !~ '^[1-9][0-9]{0,4}$' or coalesce(deliverable->>'height','') !~ '^[1-9][0-9]{0,4}$' then raise exception 'Expected unique output names and positive dimensions'; end if;
  names:=array_append(names,lower(trim(deliverable->>'name'))); outspec:=outspec||jsonb_build_array(deliverable);
 end loop;
 if cardinality(names)=0 then raise exception 'Specify at least one deliverable'; end if;
 return jsonb_build_object('version','brand-video/v1','brand',p_spec->>'brand','brief',p_spec->>'brief','frames',duration,'fps',fps,'style',coalesce(nullif(p_spec->>'style',''),'photoreal'),'shots',steps,'deliverables',outspec,'finish',array['assemble_edit','check_sound_and_timing','independent_review','director_signoff','render_deliverables','verify_files','register_production_record'],'status','plan_only');
end $$;
revoke all on function public.avt_brand_plan_v1(jsonb) from public,anon;
grant execute on function public.avt_brand_plan_v1(jsonb) to authenticated;


create or replace function public.avt_save_brand_run_v1(p_project_id uuid,p_run_key text,p_spec jsonb,p_files jsonb,p_archive_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare plan jsonb; rid uuid; receipt jsonb; item jsonb;
begin
 plan:=public.avt_brand_plan_v1(p_spec);
 for item in select value from jsonb_array_elements(plan->'deliverables') loop
 if not exists(select 1 from jsonb_array_elements(p_files) f where f->>'role' in ('master','alternate') and f->>'name'=item->>'name') then raise exception 'Missing output in manifest: %', item->>'name'; end if;
 end loop;
 rid:=public.avt_register_brand_run(p_project_id,p_run_key,jsonb_build_object('spec',p_spec,'plan',plan),p_files,p_archive_id);
 select to_jsonb(s) into strict receipt from public.avt_brand_run_status s where s.run_id=rid and s.project_id=p_project_id;
 return receipt;
end $$;
revoke all on function public.avt_save_brand_run_v1(uuid,text,jsonb,jsonb,uuid) from public,anon;
grant execute on function public.avt_save_brand_run_v1(uuid,text,jsonb,jsonb,uuid) to authenticated;
comment on function public.avt_brand_plan_v1(jsonb) is 'Reusable brand-video plan, zero-based half-open frames. Planning only. No generation, approvals or spend.';
comment on function public.avt_save_brand_run_v1(uuid,text,jsonb,jsonb,uuid) is 'One immutable run receipt per project and revision. Supply project ID, stable run key, brand spec with deliverable filenames, file manifest and optional archive ID. Reuse the same request after transient failures. File status reflects matching metadata, not playback or approval.';

create or replace function public.avt_file_archived_media_v1(p_project uuid,p_run uuid,p_name text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare f record; uid uuid:=auth.uid(); ext text; kind public.project_asset_type; bucket text; path text; result uuid;
begin
 if uid is null or not exists(select 1 from public.video_projects p where p.id=p_project and p.user_id=uid) then raise exception 'Project unavailable'; end if;
 select * into strict f from public.avt_brand_file_status s where s.run_id=p_run and s.project_id=p_project and s.filename=p_name;
 if f.file_state='asset_record_matched' then return f.asset_id; end if;
 if f.file_state<>'archived_only' then raise exception 'No archived media'; end if;
 ext:=lower(substring(p_name from '[.]([a-zA-Z0-9]+)$'));
 if f.file_role in ('master','alternate','source') and ext in ('mp4','mov','webm') then
   kind:=case f.file_role when 'master' then 'edited_clip' when 'alternate' then 'social_cutdown' else 'generated_clip' end;
 elsif f.file_role='source' and ext in ('png','jpg','jpeg','webp') then kind:='generated_still';
 elsif f.file_role in ('logo','derived_logo') and ext in ('pdf','png','jpg','jpeg','webp') then kind:='reference_image';
 elsif f.file_role='audio' and ext in ('wav','mp3','m4a') then kind:='sfx';
 elsif f.file_role='captions' and ext in ('srt','vtt') then kind:='lyrics_doc';
 else raise exception 'Unsupported media role or format'; end if;
 bucket:=case when kind in ('reference_image','lyrics_doc') then 'project-references' else 'project-clips' end;
 path:=uid::text||'/'||p_project::text||'/brand/'||f.sha256||'.'||ext;
 perform pg_advisory_xact_lock(hashtextextended(p_project::text||f.sha256,0));
 select id into result from public.project_assets where project_id=p_project and user_id=uid and sha256=f.sha256 and size_bytes=f.bytes limit 1;
 if result is not null then return result; end if;
 if not exists(select 1 from storage.objects o where o.bucket_id=bucket and o.name=path and o.owner_id=uid::text and (o.metadata->>'size')::bigint=f.bytes) then raise exception 'Stored media unavailable or incorrect size'; end if;
 insert into public.project_assets(user_id,project_id,asset_type,file_url,origin,sha256,size_bytes,notes,metadata_json)
 values(uid,p_project,kind,path,case when f.file_role='source' then 'generated' else 'edit' end,f.sha256,f.bytes,p_name,
 jsonb_build_object('brand_run',p_run,'original_filename',p_name,'role',f.file_role,'hash_source','archive_manifest','requires_review',true)) returning id into result;
 return result;
end $$;
revoke all on function public.avt_file_archived_media_v1(uuid,uuid,text) from public,anon;
grant execute on function public.avt_file_archived_media_v1(uuid,uuid,text) to authenticated;