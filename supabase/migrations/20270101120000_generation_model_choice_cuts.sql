-- Per-cut generation model choices.
-- Class C. Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq.
-- Do not use the Supabase CLI.
-- Apply before redeploying avt-mcp and the functions that call decideModelChoice.
--
-- A shot can cover several edit cuts with different confirmed models.
-- section, cut_key and cut_version stay nullable so a project-level or
-- shot-level row keeps working as it does today. backup_model is the
-- routing backup; it does not authorize a paid call until that backup is
-- recorded as its own active row for the same cut. status is active, hold
-- or superseded. A hold refuses the paid call for that cut.
--
-- The Verse 1 backfill is not in this file. It is the idempotent script
-- scripts/backfill_verse1_cut_model_choices.sql, scoped to one project.

alter table public.generation_model_choices
  add column if not exists section text,
  add column if not exists cut_key text,
  add column if not exists cut_version text,
  add column if not exists backup_model text,
  add column if not exists status text;

update public.generation_model_choices
set status = case when superseded_at is null then 'active' else 'superseded' end
where status is null;

alter table public.generation_model_choices
  alter column status set default 'active';

alter table public.generation_model_choices
  alter column status set not null;

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_status_check;

alter table public.generation_model_choices
  add constraint generation_model_choices_status_check
  check (status in ('active', 'hold', 'superseded'));

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_model_len;

alter table public.generation_model_choices
  alter column model drop not null;

alter table public.generation_model_choices
  add constraint generation_model_choices_model_len
  check (
    (status = 'hold' and (model is null or char_length(model) between 1 and 120))
    or (status <> 'hold' and model is not null and char_length(model) between 1 and 120)
  );

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_backup_len;

alter table public.generation_model_choices
  add constraint generation_model_choices_backup_len
  check (backup_model is null or char_length(backup_model) between 1 and 120);

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_cut_key_len;

alter table public.generation_model_choices
  add constraint generation_model_choices_cut_key_len
  check (cut_key is null or char_length(cut_key) between 1 and 40);

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_section_len;

alter table public.generation_model_choices
  add constraint generation_model_choices_section_len
  check (section is null or char_length(section) between 1 and 80);

alter table public.generation_model_choices
  drop constraint if exists generation_model_choices_cut_version_len;

alter table public.generation_model_choices
  add constraint generation_model_choices_cut_version_len
  check (cut_version is null or char_length(cut_version) between 1 and 40);

create index if not exists generation_model_choices_shot_cut
  on public.generation_model_choices (project_id, shot_id, cut_key);

drop function if exists public.avt_record_generation_model(uuid, text, uuid, text, text, timestamptz, boolean);

create or replace function public.avt_record_generation_model(
  p_project_id uuid,
  p_model text,
  p_shot_id uuid default null,
  p_job_kind text default null,
  p_fendi_words text default null,
  p_instructed_at timestamptz default null,
  p_supersede boolean default false,
  p_section text default null,
  p_cut_key text default null,
  p_cut_version text default null,
  p_backup_model text default null,
  p_status text default 'active'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  v_model text := nullif(trim(coalesce(p_model, '')), '');
  v_kind text := nullif(trim(coalesce(p_job_kind, '')), '');
  v_words text := nullif(trim(coalesce(p_fendi_words, '')), '');
  v_when timestamptz := p_instructed_at;
  v_section text := nullif(trim(coalesce(p_section, '')), '');
  v_cut text := nullif(trim(coalesce(p_cut_key, '')), '');
  v_version text := nullif(trim(coalesce(p_cut_version, '')), '');
  v_backup text := nullif(trim(coalesce(p_backup_model, '')), '');
  v_status text := lower(trim(coalesce(p_status, 'active')));
  v_by text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if v_status not in ('active', 'hold') then
    raise exception 'status is active or hold';
  end if;
  if v_status = 'hold' then
    if v_model is not null and v_model !~ '^[A-Za-z0-9._:+/-]{1,120}$' then
      raise exception 'model is the id the generation call will send';
    end if;
  elsif v_model is null or v_model !~ '^[A-Za-z0-9._:+/-]{1,120}$' then
    raise exception 'model is the id the generation call will send';
  end if;
  if v_backup is not null and v_backup !~ '^[A-Za-z0-9._:+/-]{1,120}$' then
    raise exception 'backup_model is the id a later call would send, or omit it';
  end if;
  if v_kind is not null and v_kind !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'job_kind is a short label such as still or motion, or omit it';
  end if;
  if v_cut is not null and v_cut !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'cut_key is a short cut label such as 02';
  end if;
  if v_cut is not null and p_shot_id is null then
    raise exception 'cut_key needs shot_id';
  end if;
  if v_section is not null and char_length(v_section) > 80 then
    raise exception 'section is at most 80 characters';
  end if;
  if v_version is not null and char_length(v_version) > 40 then
    raise exception 'cut_version is at most 40 characters';
  end if;
  if not exists (
    select 1 from public.video_projects where id = p_project_id and user_id = v_uid
  ) then
    raise exception 'That project is not on your account.';
  end if;
  if p_shot_id is not null and not exists (
    select 1 from public.shots where id = p_shot_id and project_id = p_project_id and user_id = v_uid
  ) then
    raise exception 'That shot is not on this project.';
  end if;
  if v_cred is not null then
    if v_words is null or char_length(v_words) < 8 then
      raise exception 'An agent records a model only with Fendi''s words. Ask him, then send those words and the time he said them.';
    end if;
    if v_when is null then
      raise exception 'An agent records a model only with the time Fendi said which model to use.';
    end if;
    v_by := v_cred::text;
  else
    v_by := 'owner';
    if v_when is null then
      v_when := now();
    end if;
  end if;
  insert into public.generation_model_choices (
    user_id, project_id, shot_id, model, job_kind, fendi_words, instructed_at, confirmed_by,
    section, cut_key, cut_version, backup_model, status
  ) values (
    v_uid, p_project_id, p_shot_id, v_model, v_kind, v_words, v_when, v_by,
    v_section, v_cut, v_version, v_backup, v_status
  ) returning id into v_id;
  if p_supersede then
    update public.generation_model_choices
    set superseded_at = now(),
        status = 'superseded'
    where user_id = v_uid
      and project_id = p_project_id
      and shot_id is not distinct from p_shot_id
      and job_kind is not distinct from v_kind
      and cut_key is not distinct from v_cut
      and superseded_at is null
      and status <> 'superseded'
      and id <> v_id;
  end if;
  return jsonb_build_object(
    'id', v_id,
    'project_id', p_project_id,
    'shot_id', p_shot_id,
    'model', v_model,
    'job_kind', v_kind,
    'fendi_words', v_words,
    'instructed_at', v_when,
    'confirmed_by', v_by,
    'section', v_section,
    'cut_key', v_cut,
    'cut_version', v_version,
    'backup_model', v_backup,
    'status', v_status
  );
end $$;

revoke all on function public.avt_record_generation_model(uuid, text, uuid, text, text, timestamptz, boolean, text, text, text, text, text) from public, anon;
grant execute on function public.avt_record_generation_model(uuid, text, uuid, text, text, timestamptz, boolean, text, text, text, text, text) to authenticated;
