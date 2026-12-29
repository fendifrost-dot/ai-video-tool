-- One shot spec per slot and cut, not per cut number alone.
-- Class C. Apply in Lovable SQL after the two earlier shot-spec migrations.
-- NOT APPLIED by this PR. Not with the Supabase CLI.
--
-- Cold open cut 1 and Verse 1 cut 1 shared one row because the unique key
-- ignored slot and section. Existing rows already store slot.

update public.shot_specs
set slot = coalesce(nullif(slot, ''), nullif(spec ->> 'slot', ''), 'cut-' || cut_number::text)
where slot is null or slot = '';

alter table public.shot_specs drop constraint if exists shot_specs_project_id_shot_list_asset_id_cut_number_key;

alter table public.shot_specs
  add constraint shot_specs_project_list_slot_cut_key
  unique (project_id, shot_list_asset_id, slot, cut_number);

create or replace function public.avt_upsert_shot_spec(
  p_project_id uuid,
  p_shot_list_asset_id uuid,
  p_cut_number integer,
  p_shot_id uuid,
  p_spec jsonb,
  p_source_hash text,
  p_spec_hash text,
  p_change jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_rev integer;
  v_slot text := coalesce(nullif(p_spec ->> 'slot', ''), 'cut-' || p_cut_number::text);
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  insert into public.shot_specs (
    user_id, project_id, shot_list_asset_id, shot_id, cut_number, slot, section,
    spec, source_hash, spec_hash, stale, change_log, status, spec_revision
  ) values (
    v_uid, p_project_id, p_shot_list_asset_id, p_shot_id, p_cut_number,
    v_slot, nullif(p_spec ->> 'section', ''),
    p_spec, p_source_hash, p_spec_hash, false,
    case when p_change is null then '[]'::jsonb else jsonb_build_array(p_change) end,
    coalesce(p_spec ->> 'status', 'draft'), 1
  )
  on conflict (project_id, shot_list_asset_id, slot, cut_number) do update
    set spec = excluded.spec,
        shot_id = excluded.shot_id,
        slot = excluded.slot,
        section = excluded.section,
        source_hash = excluded.source_hash,
        spec_hash = excluded.spec_hash,
        stale = false,
        change_log = case
          when p_change is null then public.shot_specs.change_log
          else public.shot_specs.change_log || jsonb_build_array(p_change)
        end,
        spec_revision = public.shot_specs.spec_revision + 1,
        updated_at = now()
    where public.shot_specs.user_id = v_uid
  returning id, spec_revision into v_id, v_rev;
  return jsonb_build_object('id', v_id, 'spec_revision', v_rev, 'spec_hash', p_spec_hash, 'stale', false);
end $$;

revoke all on function public.avt_upsert_shot_spec(uuid, uuid, integer, uuid, jsonb, text, text, jsonb) from public, anon;
grant execute on function public.avt_upsert_shot_spec(uuid, uuid, integer, uuid, jsonb, text, text, jsonb) to authenticated;
