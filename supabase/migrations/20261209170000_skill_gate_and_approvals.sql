-- Skill gate and override approval. Class C. Apply in Lovable's SQL editor on
-- project qoyxgnkvjukovkrvdaiq. Do not use the Supabase CLI.
--
-- A job that leaves a pinned skill is refused. Free shot numbers are not checked.
-- The identity that requested a deviation, or did the work, cannot approve it.
-- Fendi's own session can approve. A credential he has put on skill_approvers
-- can approve only with his exact words and the time he said them.
-- An agent session cannot edit that list.

alter table public.production_skill_versions
  add column if not exists parameter_schema jsonb not null default '{"locked":{},"free":[],"required_checks":[]}'::jsonb;

create table if not exists public.skill_approvers (
  owner_user_id uuid not null,
  credential_id uuid not null references public.batch_credentials (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_user_id, credential_id)
);

create table if not exists public.skill_override_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  shot_id uuid not null,
  skill_version_id uuid not null,
  reason text not null,
  status text not null default 'requested',
  requester_id text not null,
  requester_label text not null,
  approver_id text,
  approver_label text,
  fendi_words text,
  instructed_at timestamptz,
  display text,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  constraint skill_override_reason_len check (char_length(trim(reason)) >= 8),
  constraint skill_override_status check (status in ('requested', 'approved')),
  constraint skill_override_approver_differs check (approver_id is null or approver_id <> requester_id)
);

create table if not exists public.skill_check_passes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  shot_id uuid not null,
  skill_version_id uuid not null,
  check_key text not null,
  passed boolean not null,
  notes text not null default '',
  recorded_by text not null,
  created_at timestamptz not null default now(),
  unique (shot_id, skill_version_id, check_key)
);

create table if not exists public.shot_skill_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null,
  shot_id uuid not null,
  skill_version_id uuid not null,
  requester_id text not null,
  created_at timestamptz not null default now()
);

alter table public.skill_approvers enable row level security;
alter table public.skill_override_requests enable row level security;
alter table public.skill_check_passes enable row level security;
alter table public.shot_skill_runs enable row level security;

drop policy if exists skill_approvers_owner on public.skill_approvers;
create policy skill_approvers_owner on public.skill_approvers
  for all using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid());

drop policy if exists skill_override_requests_read on public.skill_override_requests;
create policy skill_override_requests_read on public.skill_override_requests
  for select using (user_id = auth.uid());

drop policy if exists skill_check_passes_read on public.skill_check_passes;
create policy skill_check_passes_read on public.skill_check_passes
  for select using (user_id = auth.uid());

drop policy if exists shot_skill_runs_read on public.shot_skill_runs;
create policy shot_skill_runs_read on public.shot_skill_runs
  for select using (user_id = auth.uid());

grant select, insert, delete on public.skill_approvers to authenticated;
grant select on public.skill_override_requests to authenticated;
grant select on public.skill_check_passes to authenticated;
grant select on public.shot_skill_runs to authenticated;

create or replace function public.avt_request_credential()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  headers text := current_setting('request.headers', true);
  token text;
begin
  if headers is null or headers = '' then
    return null;
  end if;
  begin
    token := headers::json->>'authorization';
  exception when others then
    return null;
  end;
  if token is null or token = '' then
    return null;
  end if;
  if lower(token) like 'bearer %' then
    token := substr(token, 8);
  end if;
  return (
    select s.credential_id
    from public.batch_credential_sessions s
    where s.access_token = token
      and s.expires_at > now()
    limit 1
  );
end $$;

revoke all on function public.avt_request_credential() from public, anon;
grant execute on function public.avt_request_credential() to authenticated, service_role;

create or replace function public.avt_guard_approver_list()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.avt_request_credential() is not null then
    raise exception 'An agent cannot change the approver list. Fendi sets it in the app.';
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists skill_approvers_no_agent on public.skill_approvers;
create trigger skill_approvers_no_agent
  before insert or update or delete on public.skill_approvers
  for each row execute function public.avt_guard_approver_list();

create or replace function public.avt_skill_task(p_settings jsonb)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_settings->>'task', '') <> '' then p_settings->>'task'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'meditate-crane' then 'crane-and-lens'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'dress-clip' then 'face-preserving-clothing-swap'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'his-take-in-a-built-plate' then 'his-take-in-built-plate'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'lens_look.py' then 'lens-look'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'replace_him_in_clip.py' then 'real-take-replaces-generated'
    when coalesce(p_settings->>'method_id', p_settings->>'function', p_settings->>'tool', '') = 'render_ursa_card.py' then 'ursa-hause-card'
    when coalesce(p_settings->>'function', '') = 'montage-shot'
      and (p_settings->>'sync' = 'loose' or p_settings->>'mouth' = 'silent') then 'recipe-f-silent-broll'
    else null
  end
$$;

create or replace function public.avt_apply_skill_gate(
  p_user_id uuid,
  p_project_id uuid,
  p_shot_id uuid,
  p_skill_version_id uuid,
  p_settings jsonb
) returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_task text := public.avt_skill_task(coalesce(p_settings, '{}'::jsonb));
  v_slug text;
  v_version uuid;
  v_locked jsonb;
  v_key text;
  v_expected text;
  v_actual text;
begin
  if v_task is null or p_project_id is null then
    return p_skill_version_id;
  end if;
  select s.slug, p.skill_version_id, coalesce(v.parameter_schema->'locked', '{}'::jsonb)
    into v_slug, v_version, v_locked
  from public.project_skill_pins p
  join public.production_skills s on s.id = p.skill_id
  join public.production_skill_versions v on v.id = p.skill_version_id
  where p.user_id = p_user_id
    and p.project_id = p_project_id
    and s.slug = v_task
  limit 1;
  if v_version is null then
    return p_skill_version_id;
  end if;
  if p_shot_id is not null and exists (
    select 1 from public.skill_override_requests r
    where r.user_id = p_user_id
      and r.shot_id = p_shot_id
      and r.skill_version_id = v_version
      and r.status = 'approved'
  ) then
    return coalesce(p_skill_version_id, v_version);
  end if;
  if p_skill_version_id is not null and p_skill_version_id <> v_version then
    raise exception 'This job leaves the pinned skill % (version %). The rule is to use that skill and not change a locked setting. This job names skill version % instead of %.',
      v_slug, v_version, p_skill_version_id, v_version;
  end if;
  for v_key, v_expected in
    select key, value from jsonb_each_text(v_locked)
  loop
    if coalesce(p_settings, '{}'::jsonb) ? v_key then
      v_actual := p_settings->>v_key;
      if v_actual is not null and v_actual <> '' and v_actual <> v_expected then
        raise exception 'This job leaves the pinned skill % (version %). The rule is to use that skill and not change a locked setting. Locked setting % is %. This job says %.',
          v_slug, v_version, v_key, v_expected, v_actual;
      end if;
    end if;
  end loop;
  return v_version;
end $$;

revoke all on function public.avt_apply_skill_gate(uuid, uuid, uuid, uuid, jsonb) from public, anon;
grant execute on function public.avt_apply_skill_gate(uuid, uuid, uuid, uuid, jsonb) to authenticated, service_role;

create or replace function public.avt_gate_edit_render()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shot uuid;
  v_version uuid;
  v_actor text;
begin
  if new.project_id is null then
    return new;
  end if;
  begin
    v_shot := nullif(new.settings->>'shot_id', '')::uuid;
  exception when others then
    v_shot := null;
  end;
  v_version := public.avt_apply_skill_gate(new.user_id, new.project_id, v_shot, new.skill_version_id, new.settings);
  new.skill_version_id := v_version;
  if v_shot is not null and v_version is not null then
    v_actor := coalesce(public.avt_request_credential()::text, new.user_id::text);
    insert into public.shot_skill_runs (user_id, project_id, shot_id, skill_version_id, requester_id)
    values (new.user_id, new.project_id, v_shot, v_version, v_actor);
  end if;
  return new;
end $$;

drop trigger if exists edit_renders_skill_gate on public.edit_renders;
create trigger edit_renders_skill_gate
  before insert on public.edit_renders
  for each row execute function public.avt_gate_edit_render();

create or replace function public.avt_gate_provider_job()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shot uuid;
  v_version uuid;
  v_actor text;
begin
  begin
    v_shot := nullif(coalesce(new.request_payload_json->>'shot_id', new.request_payload_json->>'shotId'), '')::uuid;
  exception when others then
    v_shot := null;
  end;
  v_version := public.avt_apply_skill_gate(new.user_id, new.project_id, v_shot, null, new.request_payload_json);
  if v_shot is not null and v_version is not null and public.avt_skill_task(new.request_payload_json) is not null then
    v_actor := coalesce(public.avt_request_credential()::text, new.user_id::text);
    insert into public.shot_skill_runs (user_id, project_id, shot_id, skill_version_id, requester_id)
    values (new.user_id, new.project_id, v_shot, v_version, v_actor);
  end if;
  return new;
end $$;

drop trigger if exists provider_jobs_skill_gate on public.provider_jobs;
create trigger provider_jobs_skill_gate
  before insert on public.provider_jobs
  for each row execute function public.avt_gate_provider_job();

create or replace function public.avt_gate_shot_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := coalesce(public.avt_request_credential()::text, auth.uid()::text);
  v_missing text;
  v_slug text;
  v_version uuid;
begin
  if not (
    (new.status = 'approved' and old.status is distinct from 'approved')
    or (new.locked is true and old.locked is distinct from true)
  ) then
    return new;
  end if;
  if public.avt_request_credential() is not null and current_setting('avt.approval_rpc', true) is distinct from '1' then
    raise exception 'An agent cannot mark this shot approved or locked. A designated approver, or Fendi in the app, does that.';
  end if;
  if exists (
    select 1 from public.shot_skill_runs r
    where r.shot_id = new.id and r.requester_id = v_actor
  ) then
    raise exception 'The identity that did this work cannot approve it.';
  end if;
  select string_agg(missing.check_key, ', '), missing.slug, missing.skill_version_id
    into v_missing, v_slug, v_version
  from (
    select r.skill_version_id, s.slug, chk.check_key
    from public.shot_skill_runs r
    join public.production_skill_versions v on v.id = r.skill_version_id
    join public.production_skills s on s.id = v.skill_id
    cross join lateral jsonb_array_elements_text(coalesce(v.parameter_schema->'required_checks', '[]'::jsonb)) as chk(check_key)
    where r.shot_id = new.id
      and not exists (
        select 1 from public.skill_check_passes p
        where p.shot_id = new.id
          and p.skill_version_id = r.skill_version_id
          and p.check_key = chk.check_key
          and p.passed
      )
  ) missing
  group by missing.slug, missing.skill_version_id
  limit 1;
  if v_missing is not null then
    raise exception 'This shot cannot be approved. The skill % (version %) still needs a recorded pass for: %.',
      v_slug, v_version, v_missing;
  end if;
  return new;
end $$;

drop trigger if exists shots_skill_approval on public.shots;
create trigger shots_skill_approval
  before update on public.shots
  for each row execute function public.avt_gate_shot_approval();

create or replace function public.request_skill_override(p_shot_id uuid, p_skill_version_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  v_project uuid;
  v_label text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 8 then
    raise exception 'An override request needs a reason.';
  end if;
  select project_id into v_project from public.shots where id = p_shot_id and user_id = v_uid;
  if v_project is null then
    raise exception 'shot not found';
  end if;
  if not exists (select 1 from public.production_skill_versions where id = p_skill_version_id and user_id = v_uid) then
    raise exception 'skill version not found';
  end if;
  if v_cred is null then
    v_label := 'Fendi';
  else
    select label into v_label from public.batch_credentials where id = v_cred;
  end if;
  insert into public.skill_override_requests (
    user_id, project_id, shot_id, skill_version_id, reason, requester_id, requester_label
  ) values (
    v_uid, v_project, p_shot_id, p_skill_version_id, trim(p_reason),
    coalesce(v_cred::text, v_uid::text), coalesce(v_label, 'agent')
  ) returning id into v_id;
  return v_id;
end $$;

create or replace function public.approve_skill_override(p_request_id uuid, p_fendi_words text, p_instructed_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cred uuid := public.avt_request_credential();
  rec public.skill_override_requests%rowtype;
  v_approver text;
  v_label text;
  v_display text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  select * into rec from public.skill_override_requests where id = p_request_id and user_id = v_uid;
  if rec.id is null then
    raise exception 'That override request is not on your account.';
  end if;
  if rec.status = 'approved' then
    return jsonb_build_object('id', rec.id, 'already', true, 'display', rec.display);
  end if;
  if v_cred is not null then
    if not exists (select 1 from public.skill_approvers where owner_user_id = v_uid and credential_id = v_cred) then
      raise exception 'This agent is not a designated approver. Fendi chooses approvers in the app.';
    end if;
    if v_cred::text = rec.requester_id then
      raise exception 'The identity that requested this deviation cannot approve it.';
    end if;
    if coalesce(trim(p_fendi_words), '') = '' then
      raise exception 'An approver agent has to include Fendi''s exact words.';
    end if;
    if p_instructed_at is null then
      raise exception 'An approver agent has to include the time Fendi gave that instruction.';
    end if;
    select label into v_label from public.batch_credentials where id = v_cred;
    v_approver := v_cred::text;
    v_display := format('Approved by %s on Fendi''s instruction: "%s"', coalesce(v_label, 'approver'), trim(p_fendi_words));
  else
    if v_uid::text = rec.requester_id then
      raise exception 'The identity that requested this deviation cannot approve it.';
    end if;
    v_approver := v_uid::text;
    v_label := 'Fendi';
    v_display := 'Approved by Fendi in the app.';
  end if;
  update public.skill_override_requests
  set status = 'approved',
      approver_id = v_approver,
      approver_label = v_label,
      fendi_words = nullif(trim(coalesce(p_fendi_words, '')), ''),
      instructed_at = p_instructed_at,
      display = v_display,
      approved_at = now()
  where id = rec.id;
  return jsonb_build_object('id', rec.id, 'already', false, 'display', v_display, 'approver_id', v_approver);
end $$;

create or replace function public.record_skill_check(
  p_shot_id uuid,
  p_skill_version_id uuid,
  p_check_key text,
  p_passed boolean,
  p_notes text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if p_check_key is null or char_length(trim(p_check_key)) = 0 then
    raise exception 'A check needs a name.';
  end if;
  if not exists (select 1 from public.shots where id = p_shot_id and user_id = v_uid) then
    raise exception 'shot not found';
  end if;
  insert into public.skill_check_passes (user_id, shot_id, skill_version_id, check_key, passed, notes, recorded_by)
  values (v_uid, p_shot_id, p_skill_version_id, trim(p_check_key), coalesce(p_passed, false), coalesce(p_notes, ''), coalesce(public.avt_request_credential()::text, v_uid::text))
  on conflict (shot_id, skill_version_id, check_key)
  do update set passed = excluded.passed, notes = excluded.notes, recorded_by = excluded.recorded_by, created_at = now()
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.request_skill_override(uuid, uuid, text) from public, anon;
revoke all on function public.approve_skill_override(uuid, text, timestamptz) from public, anon;
revoke all on function public.record_skill_check(uuid, uuid, text, boolean, text) from public, anon;
grant execute on function public.request_skill_override(uuid, uuid, text) to authenticated;
grant execute on function public.approve_skill_override(uuid, text, timestamptz) to authenticated;
grant execute on function public.record_skill_check(uuid, uuid, text, boolean, text) to authenticated;

update public.production_skill_versions v
set parameter_schema = spec.schema
from public.production_skills s
join (values
  ('face-preserving-clothing-swap', '{"method":"face-preserving-clothing-swap","locked":{"tool":"dress-clip","segmenter":"mediapipe","head_fit":"off"},"free":[],"required_checks":["identity"]}'::jsonb),
  ('his-take-in-built-plate', '{"method":"his-take-in-built-plate","locked":{"tool":"blender","pixels":"real"},"free":["scale","lens_blur","light_wrap","grain","sun","shadow"],"required_checks":["grain_last"]}'::jsonb),
  ('real-take-replaces-generated', '{"method":"real-take-replaces-generated","locked":{"tool":"replace_him_in_clip.py"},"free":["segments"],"required_checks":["identity"]}'::jsonb),
  ('recipe-f-silent-broll', '{"method":"recipe-f-silent-broll","locked":{"tool":"montage-shot","sync":"loose","mouth":"silent"},"free":["motion","lines"],"required_checks":["mouth_sync"]}'::jsonb),
  ('animate-a-still', '{"method":"animate-a-still","locked":{"tool":"montage-shot"},"free":["light","duration","lines"],"required_checks":[]}'::jsonb),
  ('crane-and-lens', '{"method":"crane-and-lens","locked":{"tool":"blender"},"free":["rise","push","side","tilt","pan","zoom","ease","lock_on","lock_x","lock_y","blend_in","blend_out","lock_angle_cap","framing"],"required_checks":[]}'::jsonb),
  ('recut-from-raw', '{"method":"recut-from-raw","locked":{"tool":"ffmpeg","encodes":"1"},"free":[],"required_checks":[]}'::jsonb),
  ('lens-look', '{"method":"lens-look","locked":{"tool":"lens_look.py"},"free":["focal_mm","aperture","mode"],"required_checks":[]}'::jsonb),
  ('ursa-hause-card', '{"method":"ursa-hause-card","locked":{"tool":"render_ursa_card.py","fps":"24","seconds":"3.5"},"free":["variant","aspect"],"required_checks":[]}'::jsonb)
) as spec(slug, schema) on spec.slug = s.slug
where v.skill_id = s.id and v.is_current;
