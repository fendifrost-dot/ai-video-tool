-- Disposable test database only. Use two seeded test accounts.
-- Covers save/receipt isolation plus archive byte read, direct byte select,
-- filing cross-account, and anon refusals (Class C A3).
-- Anon assertions catch ONLY insufficient_privilege (42501). A successful
-- call followed by a P0001 sentinel must NOT be swallowed (re-check A3.2).
begin;
do $$
declare
  u uuid;
  v uuid;
  p uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  r uuid;
  archive uuid;
  receipt jsonb;
  files jsonb;
  spec jsonb;
  chunk jsonb;
begin
  select id into strict u from auth.users order by id limit 1;
  select id into strict v from auth.users order by id offset 1 limit 1;
  if u is null or v is null or u = v then
    raise exception 'Need two distinct auth.users rows on a disposable database';
  end if;

  insert into public.video_projects (id, user_id, title) values (p, u, 'Fixture A'), (q, v, 'Fixture B');

  insert into public.avt_production_archives (id, project_id, filename, sha256, size_bytes, manifest, archive_bytes)
  values (
    gen_random_uuid(),
    p,
    'fixture.zip',
    encode(pg_catalog.sha256(convert_to('ZIP', 'UTF8')), 'hex'),
    octet_length(convert_to('ZIP', 'UTF8')),
    '[]'::jsonb,
    convert_to('ZIP', 'UTF8')
  )
  returning id into archive;

  files := jsonb_build_array(
    jsonb_build_object('name', 'final.mp4', 'role', 'master', 'sha256', repeat('a', 64), 'bytes', 12)
  );
  spec := '{"brand":"Fixture","brief":"Product reveal","fps":24,"frames":24,"shots":[{"source":"supplied","start":0,"end":24,"direction":"hold"}],"deliverables":[{"name":"final.mp4","width":1920,"height":1080}]}';

  set local role authenticated;
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);

  receipt := public.avt_save_brand_run_v1(p, 'fixture/v1', spec, files, archive);
  r := (receipt->>'run_id')::uuid;
  if r is null or receipt->>'state' is null then
    raise exception 'receipt missing';
  end if;
  if public.avt_save_brand_run_v1(p, 'fixture/v1', spec, files, archive) is distinct from receipt then
    raise exception 'replay failed';
  end if;

  chunk := public.avt_read_production_archive(p, archive, 0, 3);
  if chunk->>'data_base64' is null or (chunk->>'size_bytes')::bigint <> 3 then
    raise exception 'owner archive read failed';
  end if;

  -- Column grant: authenticated must not select archive_bytes directly.
  begin
    execute 'select archive_bytes from public.avt_production_archives where id = $1' using archive;
    raise exception 'direct archive_bytes select should fail' using errcode = 'P0099';
  exception
    when insufficient_privilege then null;
    when sqlstate 'P0099' then raise;
  end;

  -- Cross-account: B cannot see A's run or read A's archive.
  perform set_config('request.jwt.claim.sub', v::text, true);
  if exists (select 1 from public.avt_brand_run_status where run_id = r) then
    raise exception 'cross account read';
  end if;
  begin
    perform public.avt_read_production_archive(p, archive, 0, 3);
    raise exception 'cross account archive read' using errcode = 'P0099';
  exception
    when raise_exception then
      if sqlerrm <> 'Archive unavailable' then raise; end if;
    when sqlstate 'P0099' then raise;
  end;
  begin
    perform public.avt_save_brand_run_v1(p, 'foreign', spec, files, archive);
    raise exception 'cross account write' using errcode = 'P0099';
  exception
    when raise_exception then
      if sqlerrm <> 'Project unavailable' then raise; end if;
    when sqlstate 'P0099' then raise;
  end;
  begin
    perform public.avt_file_archived_media_v1(p, r, 'final.mp4');
    raise exception 'cross account filing' using errcode = 'P0099';
  exception
    when raise_exception then
      if sqlerrm not in ('Project unavailable', 'No archived media') then raise; end if;
    when sqlstate 'P0099' then raise;
  end;
  if public.avt_save_brand_run_v1(q, 'fixture/v1', spec, files)->>'run_id' = r::text then
    raise exception 'shared run';
  end if;

  -- Anon: EXECUTE must be revoked. Catch only 42501. A successful call that
  -- then hits the sentinel (P0099) fails the fixture instead of being swallowed.
  set local role anon;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  begin
    perform public.avt_read_production_archive(p, archive, 0, 3);
    raise exception 'anon archive read' using errcode = 'P0099';
  exception
    when insufficient_privilege then null;
    when sqlstate 'P0099' then raise;
  end;
  begin
    perform public.avt_file_archived_media_v1(p, r, 'final.mp4');
    raise exception 'anon filing' using errcode = 'P0099';
  exception
    when insufficient_privilege then null;
    when sqlstate 'P0099' then raise;
  end;
  begin
    perform public.avt_save_brand_run_v1(p, 'anon', spec, files, archive);
    raise exception 'anon save' using errcode = 'P0099';
  exception
    when insufficient_privilege then null;
    when sqlstate 'P0099' then raise;
  end;
end $$;
rollback;
