-- Filing a shot asset, recording a spec check, and inserting an edit marker.
-- Class C. Apply in Lovable SQL after 20261230003000_shot_spec_correction_scope.sql.
-- Not with the Supabase CLI.
--
-- 1. shot_spec_approval_gate compared project_assets.asset_type (an enum) with
--    the text 'generated_image'. That label is an assignment role, not a
--    project_asset_type. Postgres coerces the IN list to the enum, so every
--    insert of a shot asset failed with:
--      invalid input value for enum project_asset_type: "generated_image"
--    even when the caller passed edited_clip or generated_clip.
--    Compare asset_type::text, and name generated_still, the enum value stills use.
--    Do not add generated_image to the enum.
--
-- 2. edit_markers.user_id had no default. The owner policy is
--    user_id = auth.uid() and the sequence is visible. An MCP insert that
--    omitted user_id failed that check. Default the column to auth.uid().
--    The policy itself is unchanged.

create or replace function public.avt_block_approval_without_spec_check()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.approval_status = 'approved'
     and (tg_op = 'INSERT' or old.approval_status is distinct from 'approved')
     and new.shot_id is not null
     and new.asset_type::text in ('generated_clip', 'edited_clip', 'generated_still') then
    if not exists (
      select 1 from public.shot_spec_reviews r
      where r.clip_asset_id = new.id and r.overall = 'pass'
    ) then
      raise exception 'cannot mark this take approved without a passing shot spec check; call avt_shot_spec_check';
    end if;
  end if;
  return new;
end $$;

create or replace function public.avt_guard_shot_spec_asset()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_spec public.shot_specs%rowtype;
  v_id uuid;
  v_hash text;
begin
  if new.shot_id is null then
    return new;
  end if;
  if new.asset_type::text not in ('generated_clip', 'edited_clip', 'generated_still') then
    return new;
  end if;
  if new.footage_role = 'reference' then
    return new;
  end if;
  v_id := nullif(new.metadata_json->>'shot_spec_id', '')::uuid;
  v_hash := nullif(new.metadata_json->>'shot_spec_hash', '');
  if v_id is null or v_hash is null then
    raise exception 'SHOT_SPEC_REQUIRED: call avt_shot_spec_get and pass shot_spec_id and shot_spec_hash before this clip is registered to a shot';
  end if;
  select * into v_spec from public.shot_specs where id = v_id;
  if v_spec.id is null or v_spec.stale or v_spec.spec_hash <> v_hash then
    raise exception 'SHOT_SPEC_REQUIRED: that shot spec is stale; call avt_shot_spec_get';
  end if;
  return new;
end $$;

alter table public.edit_markers
  alter column user_id set default auth.uid();
