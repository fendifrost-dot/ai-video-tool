-- Derived per-cut shot specs. Class C (RLS, and the generation gate reads these rows).
-- Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq after merge.
-- Not with the Supabase CLI. NOT APPLIED by the PR that adds this file.
--
-- A spec is rebuilt from shot list, continuity, sets, guides, treatment, rules,
-- notes, skills and owner corrections. Owner corrections win by timestamp.
-- Generation must pass shot_spec_id and shot_spec_hash of the current row.
-- A take cannot be marked approved without a passing shot_spec_reviews row.

create table if not exists public.shot_specs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  shot_list_asset_id uuid not null,
  shot_id uuid,
  cut_number integer not null check (cut_number >= 1 and cut_number <= 400),
  slot text,
  section text,
  spec jsonb not null,
  source_hash text not null,
  spec_hash text not null,
  stale boolean not null default false,
  change_log jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  spec_revision integer not null default 1 check (spec_revision >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, shot_list_asset_id, cut_number)
);

create index if not exists shot_specs_project_shot_idx on public.shot_specs (project_id, shot_id, cut_number);
create index if not exists shot_specs_project_section_idx on public.shot_specs (project_id, section, cut_number);

create table if not exists public.shot_spec_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  cut_number integer not null default 0,
  field text not null,
  value jsonb not null,
  who text not null,
  "when" text not null,
  why text not null,
  created_at timestamptz not null default now()
);

create index if not exists shot_spec_corrections_project_idx
  on public.shot_spec_corrections (project_id, cut_number, created_at);

create table if not exists public.shot_spec_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.video_projects(id) on delete cascade,
  shot_spec_id uuid not null references public.shot_specs(id) on delete cascade,
  clip_asset_id uuid not null,
  spec_hash text not null,
  items jsonb not null,
  notes text,
  overall text not null check (overall in ('pass', 'fail')),
  reviewed_by text not null,
  reviewed_at text not null,
  why text not null,
  created_at timestamptz not null default now()
);

create index if not exists shot_spec_reviews_clip_idx
  on public.shot_spec_reviews (clip_asset_id, created_at desc);

alter table public.shot_specs enable row level security;
alter table public.shot_spec_corrections enable row level security;
alter table public.shot_spec_reviews enable row level security;

drop policy if exists shot_specs_read on public.shot_specs;
create policy shot_specs_read on public.shot_specs for select using (user_id = auth.uid());
drop policy if exists shot_spec_corrections_read on public.shot_spec_corrections;
create policy shot_spec_corrections_read on public.shot_spec_corrections for select using (user_id = auth.uid());
drop policy if exists shot_spec_reviews_read on public.shot_spec_reviews;
create policy shot_spec_reviews_read on public.shot_spec_reviews for select using (user_id = auth.uid());

revoke all on table public.shot_specs from anon, authenticated;
revoke all on table public.shot_spec_corrections from anon, authenticated;
revoke all on table public.shot_spec_reviews from anon, authenticated;
grant select on table public.shot_specs to authenticated;
grant select on table public.shot_spec_corrections to authenticated;
grant select on table public.shot_spec_reviews to authenticated;
grant all on table public.shot_specs to service_role;
grant all on table public.shot_spec_corrections to service_role;
grant all on table public.shot_spec_reviews to service_role;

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
    nullif(p_spec ->> 'slot', ''), nullif(p_spec ->> 'section', ''),
    p_spec, p_source_hash, p_spec_hash, false,
    case when p_change is null then '[]'::jsonb else jsonb_build_array(p_change) end,
    coalesce(p_spec ->> 'status', 'draft'), 1
  )
  on conflict (project_id, shot_list_asset_id, cut_number) do update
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

create or replace function public.avt_record_shot_spec_correction(
  p_project_id uuid,
  p_cut_number integer,
  p_field text,
  p_value jsonb,
  p_who text,
  p_when text,
  p_why text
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
  if not exists (select 1 from public.video_projects where id = p_project_id and user_id = v_uid) then
    raise exception 'project not found';
  end if;
  insert into public.shot_spec_corrections (user_id, project_id, cut_number, field, value, who, "when", why)
  values (v_uid, p_project_id, coalesce(p_cut_number, 0), p_field, p_value, trim(p_who), trim(p_when), trim(p_why))
  returning id into v_id;
  update public.shot_specs set stale = true, updated_at = now()
    where user_id = v_uid and project_id = p_project_id
      and (p_cut_number = 0 or cut_number = p_cut_number);
  return jsonb_build_object('id', v_id, 'stale', true);
end $$;

create or replace function public.avt_record_shot_spec_review(
  p_project_id uuid,
  p_shot_spec_id uuid,
  p_clip_asset_id uuid,
  p_spec_hash text,
  p_items jsonb,
  p_notes text,
  p_change jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_spec public.shot_specs%rowtype;
  v_overall text := 'pass';
  v_item jsonb;
  v_id uuid;
  v_who text := nullif(trim(coalesce(p_change ->> 'who', '')), '');
  v_when text := nullif(trim(coalesce(p_change ->> 'when', '')), '');
  v_why text := nullif(trim(coalesce(p_change ->> 'why', '')), '');
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if v_who is null or v_when is null or v_why is null then
    raise exception 'a review needs who, when and why';
  end if;
  select * into v_spec from public.shot_specs where id = p_shot_spec_id and user_id = v_uid and project_id = p_project_id;
  if v_spec.id is null then raise exception 'shot spec not found'; end if;
  if v_spec.stale or v_spec.spec_hash <> p_spec_hash then
    raise exception 'that shot spec is stale; call avt_shot_spec_get and check the current hash';
  end if;
  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if coalesce(v_item ->> 'result', '') not in ('pass', 'fail') then
      raise exception 'each item result is pass or fail';
    end if;
    if (v_item ->> 'result') = 'fail' then v_overall := 'fail'; end if;
  end loop;
  insert into public.shot_spec_reviews (
    user_id, project_id, shot_spec_id, clip_asset_id, spec_hash, items, notes, overall, reviewed_by, reviewed_at, why
  ) values (
    v_uid, p_project_id, p_shot_spec_id, p_clip_asset_id, p_spec_hash, p_items,
    nullif(trim(coalesce(p_notes, '')), ''), v_overall, v_who, v_when, v_why
  ) returning id into v_id;
  return jsonb_build_object('id', v_id, 'overall', v_overall, 'shot_spec_id', p_shot_spec_id, 'clip_asset_id', p_clip_asset_id);
end $$;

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
     and new.asset_type in ('generated_clip', 'edited_clip', 'generated_still', 'generated_image') then
    if not exists (
      select 1 from public.shot_spec_reviews r
      where r.clip_asset_id = new.id and r.overall = 'pass'
    ) then
      raise exception 'cannot mark this take approved without a passing shot spec check; call avt_shot_spec_check';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists shot_spec_approval_gate on public.project_assets;
create trigger shot_spec_approval_gate
  before insert or update of approval_status on public.project_assets
  for each row execute function public.avt_block_approval_without_spec_check();

revoke all on function public.avt_upsert_shot_spec(uuid, uuid, integer, uuid, jsonb, text, text, jsonb) from public, anon;
revoke all on function public.avt_record_shot_spec_correction(uuid, integer, text, jsonb, text, text, text) from public, anon;
revoke all on function public.avt_record_shot_spec_review(uuid, uuid, uuid, text, jsonb, text, jsonb) from public, anon;
grant execute on function public.avt_upsert_shot_spec(uuid, uuid, integer, uuid, jsonb, text, text, jsonb) to authenticated;
grant execute on function public.avt_record_shot_spec_correction(uuid, integer, text, jsonb, text, text, text) to authenticated;
grant execute on function public.avt_record_shot_spec_review(uuid, uuid, uuid, text, jsonb, text, jsonb) to authenticated;
