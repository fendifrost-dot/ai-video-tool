-- External generation preflight, and the import gate.
-- Class C. Apply in Lovable SQL after 20261229220000_shot_specs.sql.
-- NOT APPLIED by this PR. Not with the Supabase CLI.
--
-- avt_shot_spec_preflight records that a spec was read before a generation
-- outside AVT. An import, upload to project-clips, shot assignment, or
-- timeline clip must carry the current shot_spec_id and shot_spec_hash.
-- A missing preflight is stored and flagged. It does not by itself refuse
-- the import. A missing or stale spec does refuse it.

create table if not exists public.shot_spec_preflights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  shot_spec_id uuid not null references public.shot_specs(id) on delete cascade,
  spec_hash text not null,
  provider text not null,
  model text not null,
  prompt text not null,
  caller text not null,
  created_at timestamptz not null default now()
);

alter table public.shot_spec_preflights enable row level security;
drop policy if exists shot_spec_preflights_read on public.shot_spec_preflights;
create policy shot_spec_preflights_read on public.shot_spec_preflights
  for select using (user_id = auth.uid());
revoke all on table public.shot_spec_preflights from anon, authenticated;
grant select on table public.shot_spec_preflights to authenticated;
grant all on table public.shot_spec_preflights to service_role;

alter table public.shot_asset_assignments
  add column if not exists shot_spec_id uuid,
  add column if not exists shot_spec_hash text,
  add column if not exists preflight_id uuid,
  add column if not exists spec_preflight_missing boolean not null default false;

alter table public.edit_clips
  add column if not exists shot_spec_id uuid,
  add column if not exists shot_spec_hash text,
  add column if not exists preflight_id uuid,
  add column if not exists spec_preflight_missing boolean not null default false;

create or replace function public.avt_record_shot_spec_preflight(
  p_project_id uuid,
  p_shot_spec_id uuid,
  p_spec_hash text,
  p_provider text,
  p_model text,
  p_prompt text,
  p_caller text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_spec public.shot_specs%rowtype;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  select * into v_spec from public.shot_specs
    where id = p_shot_spec_id and user_id = v_uid and project_id = p_project_id;
  if v_spec.id is null then
    raise exception 'SHOT_SPEC_REQUIRED: call avt_shot_spec_get and pass the current shot_spec_id and shot_spec_hash';
  end if;
  if v_spec.stale or v_spec.spec_hash <> p_spec_hash then
    raise exception 'SHOT_SPEC_REQUIRED: that shot spec is stale; call avt_shot_spec_get';
  end if;
  if nullif(trim(p_provider), '') is null or nullif(trim(p_model), '') is null or nullif(trim(p_caller), '') is null then
    raise exception 'preflight needs provider, model and caller';
  end if;
  insert into public.shot_spec_preflights (
    user_id, project_id, shot_spec_id, spec_hash, provider, model, prompt, caller
  ) values (
    v_uid, p_project_id, p_shot_spec_id, p_spec_hash,
    trim(p_provider), trim(p_model), coalesce(p_prompt, ''), trim(p_caller)
  ) returning id into v_id;
  return jsonb_build_object('preflight_id', v_id, 'shot_spec_id', p_shot_spec_id, 'spec_hash', p_spec_hash);
end $$;

create or replace function public.avt_guard_shot_spec_import()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_spec public.shot_specs%rowtype;
begin
  if new.shot_id is null then
    return new;
  end if;
  if (new.shot_spec_id is null or nullif(new.shot_spec_hash, '') is null) and new.asset_id is not null then
    select
      nullif(a.metadata_json->>'shot_spec_id', '')::uuid,
      nullif(a.metadata_json->>'shot_spec_hash', ''),
      nullif(a.metadata_json->>'preflight_id', '')::uuid
    into new.shot_spec_id, new.shot_spec_hash, new.preflight_id
    from public.project_assets a
    where a.id = new.asset_id;
  end if;
  if new.shot_spec_id is null or nullif(new.shot_spec_hash, '') is null then
    raise exception 'SHOT_SPEC_REQUIRED: call avt_shot_spec_get and pass shot_spec_id and shot_spec_hash before this clip lands on a shot or timeline';
  end if;
  select * into v_spec from public.shot_specs where id = new.shot_spec_id;
  if v_spec.id is null or v_spec.stale or v_spec.spec_hash <> new.shot_spec_hash then
    raise exception 'SHOT_SPEC_REQUIRED: that shot spec is stale; call avt_shot_spec_get';
  end if;
  if new.preflight_id is null then
    new.spec_preflight_missing := true;
  elsif not exists (
    select 1 from public.shot_spec_preflights p
    where p.id = new.preflight_id and p.shot_spec_id = new.shot_spec_id and p.spec_hash = new.shot_spec_hash
  ) then
    new.spec_preflight_missing := true;
  else
    new.spec_preflight_missing := false;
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
  if new.asset_type::text not in ('generated_clip', 'edited_clip', 'generated_still', 'generated_image') then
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

drop trigger if exists shot_spec_asset_gate on public.project_assets;
create trigger shot_spec_asset_gate
  before insert or update of shot_id, metadata_json
  on public.project_assets
  for each row execute function public.avt_guard_shot_spec_asset();

drop trigger if exists shot_spec_assignment_gate on public.shot_asset_assignments;
create trigger shot_spec_assignment_gate
  before insert or update of shot_id, asset_id, shot_spec_id, shot_spec_hash, preflight_id
  on public.shot_asset_assignments
  for each row execute function public.avt_guard_shot_spec_import();

drop trigger if exists shot_spec_edit_clip_gate on public.edit_clips;
create trigger shot_spec_edit_clip_gate
  before insert or update of shot_id, asset_id, shot_spec_id, shot_spec_hash, preflight_id
  on public.edit_clips
  for each row execute function public.avt_guard_shot_spec_import();

revoke all on function public.avt_record_shot_spec_preflight(uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.avt_record_shot_spec_preflight(uuid, uuid, text, text, text, text, text) to authenticated;
