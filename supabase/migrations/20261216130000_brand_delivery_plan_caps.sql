-- S2: cap brand plan CPU / payload size. Tighten register name/brief sizes.
-- Safe to re-apply: CREATE OR REPLACE.

create or replace function public.avt_brand_plan_v1(p_spec jsonb)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = ''
as $$
declare
  shot jsonb;
  deliverable jsonb;
  last_frame int := 0;
  seq int := 0;
  steps jsonb := '[]'::jsonb;
  outspec jsonb := '[]'::jsonb;
  names text[] := '{}';
  tasks text[];
  duration int;
  fps numeric;
  shot_count int;
  deliverable_count int;
begin
  if pg_column_size(p_spec) > 262144 then
    raise exception 'Spec too large';
  end if;
  if jsonb_typeof(p_spec) is distinct from 'object'
     or coalesce(trim(p_spec->>'brand'), '') = ''
     or coalesce(trim(p_spec->>'brief'), '') = '' then
    raise exception 'Supply the brand and creative brief';
  end if;
  if coalesce(p_spec->>'fps', '') !~ '^[0-9]{1,3}([.][0-9]{1,6})?$'
     or coalesce(p_spec->>'frames', '') !~ '^[1-9][0-9]{0,7}$' then
    raise exception 'Supply fps and total frames';
  end if;
  duration := (p_spec->>'frames')::int;
  fps := (p_spec->>'fps')::numeric;
  if fps <= 0 then
    raise exception 'Invalid frame rate';
  end if;
  if jsonb_typeof(p_spec->'shots') is distinct from 'array'
     or jsonb_typeof(p_spec->'deliverables') is distinct from 'array' then
    raise exception 'Supply ordered shots and deliverables';
  end if;
  shot_count := jsonb_array_length(p_spec->'shots');
  deliverable_count := jsonb_array_length(p_spec->'deliverables');
  if shot_count < 1 or shot_count > 500 then
    raise exception 'Shot count must be between 1 and 500';
  end if;
  if deliverable_count < 1 or deliverable_count > 50 then
    raise exception 'Deliverable count must be between 1 and 50';
  end if;
  for shot in select value from jsonb_array_elements(p_spec->'shots') loop
    seq := seq + 1;
    if coalesce(shot->>'start', '') !~ '^[0-9]{1,8}$'
       or coalesce(shot->>'end', '') !~ '^[0-9]{1,8}$'
       or coalesce(trim(shot->>'direction'), '') = '' then
      raise exception 'Missing frame range or direction at shot %', seq;
    end if;
    if (shot->>'start')::int <> last_frame or (shot->>'end')::int <= last_frame then
      raise exception 'Gap, overlap or empty range at shot %', seq;
    end if;
    last_frame := (shot->>'end')::int;
    if coalesce(shot->>'source', '') not in ('generate', 'supplied', 'composite', 'graphic') then
      raise exception 'Select shot source %', seq;
    end if;
    tasks := array['review_reference_rights', 'resolve_verified_method', 'confirm_storyboard_and_style'];
    if shot->>'source' = 'generate' then
      tasks := tasks || array['confirm_budget', 'generate_plate'];
    else
      tasks := tasks || array['check_source'];
    end if;
    if shot ? 'logo' then
      if coalesce(shot->>'logo', '') not in ('tracked', 'static', 'none') then
        raise exception 'Invalid logo placement';
      end if;
      if shot->>'logo' <> 'none' then
        tasks := tasks || array['check_logo_usage', 'verify_original_artwork'];
        if shot->>'logo' = 'tracked' then
          tasks := tasks || array['track_surface', 'check_occlusion'];
        end if;
        tasks := tasks || array['composite_artwork', 'compare_logo_frames'];
      end if;
    end if;
    tasks := tasks || array['inspect_motion_and_continuity', 'save_usable_ranges'];
    steps := steps || jsonb_build_array(jsonb_build_object('shot', seq, 'spec', shot, 'steps', tasks));
  end loop;
  if last_frame <> duration then
    raise exception 'Shots must cover the full running time';
  end if;
  for deliverable in select value from jsonb_array_elements(p_spec->'deliverables') loop
    if coalesce(trim(deliverable->>'name'), '') = ''
       or lower(trim(deliverable->>'name')) = any (names)
       or coalesce(deliverable->>'width', '') !~ '^[1-9][0-9]{0,4}$'
       or coalesce(deliverable->>'height', '') !~ '^[1-9][0-9]{0,4}$' then
      raise exception 'Expected unique output names and positive dimensions';
    end if;
    names := array_append(names, lower(trim(deliverable->>'name')));
    outspec := outspec || jsonb_build_array(deliverable);
  end loop;
  return jsonb_build_object(
    'version', 'brand-video/v1',
    'brand', p_spec->>'brand',
    'brief', p_spec->>'brief',
    'frames', duration,
    'fps', fps,
    'style', coalesce(nullif(p_spec->>'style', ''), 'photoreal'),
    'shots', steps,
    'deliverables', outspec,
    'finish', array[
      'assemble_edit', 'check_sound_and_timing', 'independent_review', 'director_signoff',
      'render_deliverables', 'verify_files', 'register_production_record'
    ],
    'status', 'plan_only'
  );
end;
$$;
revoke all on function public.avt_brand_plan_v1(jsonb) from public, anon;
grant execute on function public.avt_brand_plan_v1(jsonb) to authenticated;

create or replace function public.avt_register_brand_run(
  p_project_id uuid,
  p_run_key text,
  p_brief jsonb,
  p_files jsonb,
  p_archive_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rid uuid;
  item jsonb;
begin
  if auth.uid() is null
     or not exists (select 1 from public.video_projects where id = p_project_id and user_id = auth.uid()) then
    raise exception 'Project unavailable';
  end if;
  if length(trim(p_run_key)) not between 1 and 160 then
    raise exception 'Invalid run key';
  end if;
  if pg_column_size(p_brief) > 524288 then
    raise exception 'Brief too large';
  end if;
  if p_archive_id is not null
     and not exists (
       select 1 from public.avt_production_archives where id = p_archive_id and project_id = p_project_id
     ) then
    raise exception 'Archive unavailable';
  end if;
  if p_files is null
     or jsonb_typeof(p_files) <> 'array'
     or jsonb_array_length(p_files) not between 1 and 500 then
    raise exception 'Missing file manifest';
  end if;
  for item in select value from jsonb_array_elements(p_files) loop
    if coalesce(item->>'role', '') not in (
         'master', 'source', 'logo', 'derived_logo', 'audio', 'captions',
         'reference_only', 'log', 'support', 'alternate', 'rehearsal'
       )
       or coalesce(item->>'sha256', '') !~ '^[0-9a-f]{64}$'
       or coalesce(item->>'bytes', '') !~ '^[1-9][0-9]{0,15}$'
       or coalesce(trim(item->>'name'), '') = ''
       or length(item->>'name') > 512
       or item->>'name' ~ '(^/|(^|/)\.\.(/|$))' then
      raise exception 'Invalid file manifest entry';
    end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(p_files) f where f->>'role' = 'master')
     or (select count(distinct f->>'name') from jsonb_array_elements(p_files) f) <> jsonb_array_length(p_files) then
    raise exception 'Expected a master and unique filenames';
  end if;
  insert into public.avt_brand_runs (project_id, run_key, brief, expected_files, archive_id)
  values (p_project_id, p_run_key, p_brief, p_files, p_archive_id)
  on conflict (project_id, run_key) do nothing;
  select id into rid
  from public.avt_brand_runs
  where project_id = p_project_id
    and run_key = p_run_key
    and brief = p_brief
    and expected_files = p_files
    and archive_id is not distinct from p_archive_id;
  if rid is null then
    raise exception 'Run already recorded with different data. Use a new revision.';
  end if;
  return rid;
end;
$$;
revoke all on function public.avt_register_brand_run(uuid, text, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.avt_register_brand_run(uuid, text, jsonb, jsonb, uuid) to authenticated;
