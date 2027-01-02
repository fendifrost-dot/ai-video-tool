-- Short-lived pairing codes so the Mac Studio can receive a scoped machine credential
-- without a manual login. Class C (orchestration). Apply in Lovable's SQL editor on
-- project qoyxgnkvjukovkrvdaiq after the PR is merged. Not with the Supabase CLI.
--
-- The MCP tool stores only the sha256 of a 10-minute, single-use code. The exchange
-- endpoint mints a credential labelled mac-studio-cloud-render with scope headless_render.
-- Existing credentials keep scope null, which means full owner access, as today.
--
-- Rollback:
--   drop function public.create_machine_pairing_code(text, uuid);
--   drop table public.machine_pairing_codes;
--   alter table public.batch_credentials drop column if exists scope;

alter table public.batch_credentials
  add column if not exists scope text;

alter table public.batch_credentials
  drop constraint if exists batch_credentials_scope_ok;
alter table public.batch_credentials
  add constraint batch_credentials_scope_ok
  check (scope is null or scope = 'headless_render');

create table if not exists public.machine_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  code_sha256 text not null,
  created_by_credential_id uuid references public.batch_credentials(id) on delete set null,
  expires_at timestamptz not null,
  used_at timestamptz,
  credential_id uuid references public.batch_credentials(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint machine_pairing_codes_hash check (code_sha256 ~ '^[0-9a-f]{64}$')
);

create index if not exists machine_pairing_codes_hash
  on public.machine_pairing_codes (code_sha256)
  where used_at is null;

alter table public.machine_pairing_codes enable row level security;
revoke all on public.machine_pairing_codes from public, anon, authenticated;
grant all on public.machine_pairing_codes to service_role;

create or replace function public.create_machine_pairing_code(
  p_code_sha256 text,
  p_credential_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_expires timestamptz := now() + interval '10 minutes';
  v_scope text;
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;
  if coalesce((select u.is_anonymous from auth.users u where u.id = v_uid), true) then
    raise exception 'an anonymous session cannot create a pairing code';
  end if;
  if p_code_sha256 is null or p_code_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'the pairing code hash is not a sha256';
  end if;
  if p_credential_id is not null then
    select c.scope into v_scope
    from public.batch_credentials c
    where c.id = p_credential_id and c.owner_user_id = v_uid and c.revoked_at is null;
    if not found then
      raise exception 'credential not found';
    end if;
    if v_scope is not null then
      raise exception 'a scoped machine credential cannot create a pairing code';
    end if;
  end if;

  insert into public.machine_pairing_codes (owner_user_id, code_sha256, created_by_credential_id, expires_at)
  values (v_uid, p_code_sha256, p_credential_id, v_expires)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'expires_at', v_expires, 'expires_in_seconds', 600);
end $$;

revoke all on function public.create_machine_pairing_code(text, uuid) from public, anon;
grant execute on function public.create_machine_pairing_code(text, uuid) to authenticated, service_role;

comment on function public.create_machine_pairing_code(text, uuid) is
  'Store the hash of a 10-minute single-use Mac pairing code for the signed-in owner. The plaintext code is never stored.';

notify pgrst, 'reload schema';
