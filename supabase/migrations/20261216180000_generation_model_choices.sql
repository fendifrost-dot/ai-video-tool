-- Confirmed generation model, per project or per shot.
-- Class C. Apply in Lovable's SQL editor on project qoyxgnkvjukovkrvdaiq.
-- Do not use the Supabase CLI.
--
-- Fendi, 16 Dec 2026, 11:29 AM CT: the model is requested and consulted with
-- him before any work starts. An agent cannot confirm on its own say-so.
-- The owner's own session can confirm in the app. An agent session can record
-- a choice only with his words and the time he said them.
-- The model string is data. This function does not know which model is "the" model.

create table if not exists public.generation_model_choices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  shot_id uuid,
  model text not null,
  job_kind text,
  fendi_words text,
  instructed_at timestamptz,
  confirmed_by text not null,
  created_at timestamptz not null default now(),
  superseded_at timestamptz,
  constraint generation_model_choices_model_len check (char_length(model) between 1 and 120),
  constraint generation_model_choices_kind_len check (job_kind is null or char_length(job_kind) between 1 and 40)
);

create index if not exists generation_model_choices_active
  on public.generation_model_choices (project_id)
  where superseded_at is null;

alter table public.generation_model_choices enable row level security;

drop policy if exists generation_model_choices_read on public.generation_model_choices;
create policy generation_model_choices_read on public.generation_model_choices
  for select using (user_id = auth.uid());

grant select on public.generation_model_choices to authenticated;

-- Writes go through the function below. A generic insert cannot confirm a model.
revoke insert, update, delete on public.generation_model_choices from authenticated, anon;

create or replace function public.avt_record_generation_model(
  p_project_id uuid,
  p_model text,
  p_shot_id uuid default null,
  p_job_kind text default null,
  p_fendi_words text default null,
  p_instructed_at timestamptz default null,
  p_supersede boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  v_model text := trim(coalesce(p_model, ''));
  v_kind text := nullif(trim(coalesce(p_job_kind, '')), '');
  v_words text := nullif(trim(coalesce(p_fendi_words, '')), '');
  v_when timestamptz := p_instructed_at;
  v_by text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if v_model = '' or v_model !~ '^[A-Za-z0-9._:+/-]{1,120}$' then
    raise exception 'model is the id the generation call will send';
  end if;
  if v_kind is not null and v_kind !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'job_kind is a short label such as still or motion, or omit it';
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
    user_id, project_id, shot_id, model, job_kind, fendi_words, instructed_at, confirmed_by
  ) values (
    v_uid, p_project_id, p_shot_id, v_model, v_kind, v_words, v_when, v_by
  ) returning id into v_id;
  if p_supersede then
    update public.generation_model_choices
    set superseded_at = now()
    where user_id = v_uid
      and project_id = p_project_id
      and shot_id is not distinct from p_shot_id
      and job_kind is not distinct from v_kind
      and superseded_at is null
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
    'confirmed_by', v_by
  );
end $$;

revoke all on function public.avt_record_generation_model(uuid, text, uuid, text, text, timestamptz, boolean) from public, anon;
grant execute on function public.avt_record_generation_model(uuid, text, uuid, text, text, timestamptz, boolean) to authenticated;
