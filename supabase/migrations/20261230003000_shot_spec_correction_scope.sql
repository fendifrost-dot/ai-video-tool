-- Scope owner corrections to a section, shot list, slot, or shot.
-- Class C. Apply in Lovable SQL after 20261229234500_shot_spec_slot_unique.sql.
-- NOT APPLIED by this PR. Not with the Supabase CLI.
--
-- cut_number 0 means every cut inside the stored scope.
-- A correction with no scope and scope_project false is not applied.
-- 8180e550 was logged for Verse 1 only; its section and shot were not stored.

alter table public.shot_spec_corrections
  add column if not exists section text,
  add column if not exists shot_list_asset_id uuid,
  add column if not exists slot text,
  add column if not exists shot_id uuid,
  add column if not exists scope_project boolean not null default false;

update public.shot_spec_corrections
set section = 'Verse 1',
    scope_project = false
where id = '8180e550-f185-4c19-a35f-5aa0de0af6c9';

-- The leaked correction marked every spec stale. Leave Verse 1 stale so the
-- next read rebuilds it. Other sections rebuild on their next read as well;
-- the scoped correction will not be applied there.

drop function if exists public.avt_record_shot_spec_correction(uuid, integer, text, jsonb, text, text, text);

create or replace function public.avt_record_shot_spec_correction(
  p_project_id uuid,
  p_cut_number integer,
  p_field text,
  p_value jsonb,
  p_who text,
  p_when text,
  p_why text,
  p_section text default null,
  p_shot_list_asset_id uuid default null,
  p_slot text default null,
  p_shot_id uuid default null,
  p_scope_project boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if nullif(trim(p_who), '') is null or nullif(trim(p_when), '') is null or nullif(trim(p_why), '') is null then
    raise exception 'a correction needs who, when and why';
  end if;
  if coalesce(p_scope_project, false) is not true
     and nullif(trim(coalesce(p_section, '')), '') is null
     and p_shot_list_asset_id is null
     and nullif(trim(coalesce(p_slot, '')), '') is null
     and p_shot_id is null then
    raise exception 'a correction needs a scope: section, shot_list_asset_id, slot, or shot_id, or scope project';
  end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  insert into public.shot_spec_corrections (
    user_id, project_id, cut_number, field, value, who, "when", why,
    section, shot_list_asset_id, slot, shot_id, scope_project
  ) values (
    v_uid, p_project_id, coalesce(p_cut_number, 0), p_field, p_value, trim(p_who), trim(p_when), trim(p_why),
    nullif(trim(coalesce(p_section, '')), ''), p_shot_list_asset_id, nullif(trim(coalesce(p_slot, '')), ''), p_shot_id, coalesce(p_scope_project, false)
  ) returning id into v_id;
  update public.shot_specs set stale = true, updated_at = now()
    where user_id = v_uid and project_id = p_project_id
      and (coalesce(p_scope_project, false) or (
        (nullif(trim(coalesce(p_section, '')), '') is null or section = p_section)
        and (p_shot_list_asset_id is null or shot_list_asset_id = p_shot_list_asset_id)
        and (nullif(trim(coalesce(p_slot, '')), '') is null or slot = p_slot)
        and (p_shot_id is null or shot_id = p_shot_id)
      ))
      and (coalesce(p_cut_number, 0) = 0 or cut_number = p_cut_number);
  return jsonb_build_object('id', v_id, 'stale', true);
end $$;

revoke all on function public.avt_record_shot_spec_correction(uuid, integer, text, jsonb, text, text, text, text, uuid, text, uuid, boolean) from public, anon;
grant execute on function public.avt_record_shot_spec_correction(uuid, integer, text, jsonb, text, text, text, text, uuid, text, uuid, boolean) to authenticated;
