-- Two pieces of 20261105180000_mcp_file_asset.sql that never reached the live database.
-- Found 9 Dec 2026: avt_file_asset answered "function file_mcp_asset does not exist", and avt_delete_object
-- deleted the object but could not write its audit row (mcp_upload_events_tool_check allowed only
-- 'avt_upload_asset'). A comparison of every function and table the migrations define against the live
-- database found nothing else missing (mcp_budgets and its functions were dropped on purpose, 20261008070000).
--
-- That November file must NOT be applied whole now: it also carries an older record_mcp_upload and an older
-- mode check (no 'tus', no 'verify'), which 20261113120000_asset_store_extensions.sql replaced. This file is
-- only the constraint and the function, unchanged from the November file.
--
-- file_mcp_asset runs as the caller (security invoker), so the owner's row level security is the scope.
-- No service role. Apply in the Lovable SQL editor on project qoyxgnkvjukovkrvdaiq. No redeploy is needed:
-- avt-mcp already calls it.

alter table public.mcp_upload_events drop constraint if exists mcp_upload_events_tool_check;
alter table public.mcp_upload_events
  add constraint mcp_upload_events_tool_check
  check (tool in ('avt_upload_asset', 'avt_delete_object'));

create or replace function public.file_mcp_asset(
  p_project_id uuid,
  p_shot_id uuid,
  p_variation_id uuid,
  p_asset_type text,
  p_file_url text,
  p_source_tool text,
  p_approval_status text,
  p_footage_role text,
  p_parent_asset_id uuid,
  p_version_number int,
  p_metadata_json jsonb,
  p_notes text,
  p_role text,
  p_source_in_seconds double precision,
  p_source_out_seconds double precision,
  p_sort_order int,
  p_slip_seconds double precision,
  p_assignment_notes text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_project uuid;
  v_variation uuid;
  v_asset uuid;
  v_assignment uuid;
  v_sort int;
  v_demoted uuid[];
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if p_file_url is null
     or split_part(p_file_url, '/', 1) is distinct from auth.uid()::text
     or position('/' in p_file_url) = 0
     or position('..' in p_file_url) > 0
     or position('%' in p_file_url) > 0
     or position(chr(92) in p_file_url) > 0
     or p_file_url like '/%'
  then
    raise exception 'file_url must start with the owner id';
  end if;
  if p_asset_type is null or not exists (
    select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'project_asset_type' and e.enumlabel = p_asset_type
  ) then
    raise exception 'bad asset_type';
  end if;
  if p_source_tool is null or not exists (
    select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'provider_name' and e.enumlabel = p_source_tool
  ) then
    raise exception 'bad source_tool';
  end if;
  if p_approval_status is null or not exists (
    select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
    where t.typname = 'approval_status' and e.enumlabel = p_approval_status
  ) then
    raise exception 'bad approval_status';
  end if;
  if p_footage_role not in ('performance', 'b_roll', 'reference') then
    raise exception 'bad footage_role';
  end if;
  if p_role not in ('performance', 'b_roll', 'generated_image', 'generated_clip', 'reference') then
    raise exception 'bad role';
  end if;
  if p_slip_seconds is null or p_slip_seconds < -30 or p_slip_seconds > 30 then
    raise exception 'bad slip_seconds';
  end if;
  if p_metadata_json is null or jsonb_typeof(p_metadata_json) <> 'object' then
    raise exception 'metadata_json must be an object';
  end if;

  select s.project_id, s.variation_id into v_project, v_variation
  from public.shots s
  where s.id = p_shot_id;
  if v_project is null then
    raise exception 'shot not found';
  end if;
  if v_project is distinct from p_project_id then
    raise exception 'shot is not in that project';
  end if;
  if v_variation is distinct from p_variation_id then
    raise exception 'shot is not on that variation';
  end if;

  insert into public.project_assets (
    user_id, project_id, shot_id, asset_type, file_url, source_tool, approval_status,
    version_number, parent_asset_id, footage_role, metadata_json, notes
  ) values (
    auth.uid(), p_project_id, p_shot_id, p_asset_type::public.project_asset_type, p_file_url,
    p_source_tool::public.provider_name, p_approval_status::public.approval_status,
    coalesce(p_version_number, 1), p_parent_asset_id, p_footage_role,
    p_metadata_json, p_notes
  )
  returning id into v_asset;

  with demoted as (
    update public.shot_asset_assignments
    set is_primary = false, updated_at = now()
    where shot_id = p_shot_id
      and variation_id = p_variation_id
      and is_primary
    returning id
  )
  select coalesce(array_agg(id), array[]::uuid[]) into v_demoted from demoted;

  if p_sort_order is null then
    select coalesce(max(sort_order), 0) + 1 into v_sort
    from public.shot_asset_assignments
    where shot_id = p_shot_id and variation_id = p_variation_id;
  else
    v_sort := p_sort_order;
  end if;

  insert into public.shot_asset_assignments (
    user_id, project_id, variation_id, shot_id, asset_id, role, is_primary, sort_order,
    source_in_seconds, source_out_seconds, slip_seconds, notes, excluded
  ) values (
    auth.uid(), p_project_id, p_variation_id, p_shot_id, v_asset, p_role, true, v_sort,
    p_source_in_seconds, p_source_out_seconds, p_slip_seconds, p_assignment_notes, false
  )
  on conflict (shot_id, asset_id, role) do update
  set is_primary = true,
      excluded = false,
      variation_id = excluded.variation_id,
      sort_order = excluded.sort_order,
      source_in_seconds = excluded.source_in_seconds,
      source_out_seconds = excluded.source_out_seconds,
      slip_seconds = excluded.slip_seconds,
      notes = coalesce(excluded.notes, public.shot_asset_assignments.notes),
      updated_at = now()
  returning id into v_assignment;

  return jsonb_build_object(
    'asset_id', v_asset,
    'assignment_id', v_assignment,
    'demoted_ids', to_jsonb(v_demoted)
  );
end;
$$;

revoke all on function public.file_mcp_asset(uuid, uuid, uuid, text, text, text, text, text, uuid, int, jsonb, text, text, double precision, double precision, int, double precision, text) from public, anon;
grant execute on function public.file_mcp_asset(uuid, uuid, uuid, text, text, text, text, text, uuid, int, jsonb, text, text, double precision, double precision, int, double precision, text) to authenticated;

comment on function public.file_mcp_asset(uuid, uuid, uuid, text, text, text, text, text, uuid, int, jsonb, text, text, double precision, double precision, int, double precision, text) is
  'Insert a project_assets row and make it the primary assignment on one shot and variation. Runs as the caller. Demoted primaries stay as rows with is_primary false.';

-- PostgREST will not see the new function until its schema cache reloads.
notify pgrst, 'reload schema';
