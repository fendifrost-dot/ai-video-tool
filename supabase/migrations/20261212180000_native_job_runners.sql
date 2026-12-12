-- vfx, beat_cut, qc, and lens_look run on the edit-render worker.
-- effect_catalog is scripts/vfx/library.py EFFECTS and scripts/style/recipes.py RECIPES.
-- sync_effect_presets copies missing slugs onto the caller as drafts.
-- A slug already in the catalog is not inserted again. A preset the user
-- already has at version 1 is left alone. params_defaults stay empty.
-- Apply in Lovable's SQL editor. Do not run this with the Supabase CLI.

alter table public.edit_renders drop constraint if exists edit_renders_job_kind_check;
alter table public.edit_renders add constraint edit_renders_job_kind_check
  check (job_kind in ('edit', 'vfx', 'qc', 'blender', 'beat_cut', 'putback', 'lens_look'));

drop policy if exists edit_renders_owner on public.edit_renders;
create policy edit_renders_owner on public.edit_renders
  for all to authenticated
  using (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind in ('blender', 'vfx', 'beat_cut', 'qc', 'lens_look')
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  )
  with check (
    user_id = auth.uid()
    and (
      sequence_id in (select id from public.edit_sequences)
      or (
        job_kind in ('blender', 'vfx', 'beat_cut', 'qc', 'lens_look')
        and project_id in (select id from public.video_projects where user_id = auth.uid())
      )
    )
  );

create table if not exists public.effect_catalog (
  slug text primary key,
  name text not null,
  family text not null check (family in ('effect', 'recipe')),
  code_ref text not null,
  params_schema jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.effect_catalog enable row level security;
drop policy if exists effect_catalog_read on public.effect_catalog;
create policy effect_catalog_read on public.effect_catalog
  for select to authenticated
  using (true);

grant select on public.effect_catalog to authenticated;
grant all on public.effect_catalog to service_role;

insert into public.effect_catalog (slug, name, family, code_ref, params_schema)
select x.slug, x.name, x.family, x.code_ref, x.params_schema
from jsonb_to_recordset($catalog$[{"slug":"smoke_ember_burst","name":"smoke ember burst","family":"effect","code_ref":"scripts/vfx/library.py:smoke_ember_burst","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"frames":{"type":"integer"}}}},{"slug":"page_turn","name":"page turn","family":"effect","code_ref":"scripts/vfx/library.py:page_turn","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"progress":{"type":"number"}}}},{"slug":"seam_tick","name":"seam tick","family":"effect","code_ref":"scripts/vfx/library.py:seam_tick","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"downbeat_punch","name":"downbeat punch","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"scale":{"type":"number"},"frames":{"type":"integer"}}}},{"slug":"zoom_slam_in","name":"zoom slam in","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"envelope":{"type":"string"}}}},{"slug":"zoom_snap_out","name":"zoom snap out","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"envelope":{"type":"string"}}}},{"slug":"zoom_pull_out_crash","name":"zoom pull out crash","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"envelope":{"type":"string"}}}},{"slug":"zoom_turn","name":"zoom turn","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"envelope":{"type":"string"}}}},{"slug":"zoom_double_pump","name":"zoom double pump","family":"effect","code_ref":"scripts/vfx/library.py:apply_zoom","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"envelope":{"type":"string"}}}},{"slug":"light_wrap","name":"light wrap","family":"effect","code_ref":"scripts/vfx/library.py:light_wrap","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"side":{"type":"string"},"color":{"type":"array"}}}},{"slug":"contact_shadow","name":"contact shadow","family":"effect","code_ref":"scripts/vfx/library.py:contact_shadow","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"floor_row":{"type":"integer"}}}},{"slug":"ambient_occlusion","name":"ambient occlusion","family":"effect","code_ref":"scripts/vfx/library.py:ambient_occlusion","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"fog_haze","name":"fog haze","family":"effect","code_ref":"scripts/vfx/library.py:fog_between","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"density":{"type":"number"}}}},{"slug":"grain_match","name":"grain match","family":"effect","code_ref":"scripts/vfx/library.py:grain_match","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"sigma":{"type":"integer"},"seed":{"type":"integer"}}}},{"slug":"black_level_match","name":"black level match","family":"effect","code_ref":"scripts/vfx/library.py:match_black","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"plate_black":{"type":"integer"}}}},{"slug":"whip_smear","name":"whip smear","family":"effect","code_ref":"scripts/vfx/library.py:whip_smear","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"amount":{"type":"integer"},"direction":{"type":"string"}}}},{"slug":"luma_wipe","name":"luma wipe","family":"effect","code_ref":"scripts/vfx/library.py:luma_wipe","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"threshold":{"type":"integer"}}}},{"slug":"mask_reveal","name":"mask reveal","family":"effect","code_ref":"scripts/vfx/library.py:mask_reveal","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"split_screen","name":"split screen","family":"effect","code_ref":"scripts/vfx/library.py:split_screen","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"freeze_shatter","name":"freeze shatter","family":"effect","code_ref":"scripts/vfx/library.py:freeze_shatter","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"pieces":{"type":"integer"}}}},{"slug":"light_leak","name":"light leak","family":"effect","code_ref":"scripts/vfx/library.py:light_leak","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"strength":{"type":"integer"}}}},{"slug":"flash_frame","name":"flash frame","family":"effect","code_ref":"scripts/vfx/library.py:flash_frame","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"speed_ramp","name":"speed ramp","family":"effect","code_ref":"scripts/vfx/library.py:speed_ramp_indexes","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{"subject":{"type":"string"}}}},{"slug":"match_cut","name":"match cut","family":"effect","code_ref":"scripts/vfx/library.py:match_cut_shift","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"pixel_sort","name":"pixel sort","family":"recipe","code_ref":"scripts/style/recipes.py:pixel_sort","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"row_glitch","name":"row glitch","family":"recipe","code_ref":"scripts/style/recipes.py:row_glitch","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"chromatic","name":"chromatic","family":"recipe","code_ref":"scripts/style/recipes.py:chromatic","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"mirror","name":"mirror","family":"recipe","code_ref":"scripts/style/recipes.py:mirror","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"kaleidoscope","name":"kaleidoscope","family":"recipe","code_ref":"scripts/style/recipes.py:kaleidoscope","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"trails","name":"trails","family":"recipe","code_ref":"scripts/style/recipes.py:trails","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"halation","name":"halation","family":"recipe","code_ref":"scripts/style/recipes.py:halation","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"recipe_light_leak","name":"light leak","family":"recipe","code_ref":"scripts/style/recipes.py:light_leak","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"vhs","name":"vhs","family":"recipe","code_ref":"scripts/style/recipes.py:vhs","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"lens","name":"lens","family":"recipe","code_ref":"scripts/style/recipes.py:lens","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"motion_blur","name":"motion blur","family":"recipe","code_ref":"scripts/style/recipes.py:motion_blur","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"freeze","name":"freeze","family":"recipe","code_ref":"scripts/style/recipes.py:freeze","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}},{"slug":"signal_replay","name":"signal replay","family":"recipe","code_ref":"scripts/style/recipes.py:signal_replay","params_schema":{"type":"object","additionalProperties":true,"required":[],"properties":{}}}]$catalog$::jsonb)
  as x(slug text, name text, family text, code_ref text, params_schema jsonb)
where not exists (
  select 1 from public.effect_catalog e where e.slug = x.slug
);

create or replace function public.sync_effect_presets(p_skill_version_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  inserted integer := 0;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if not exists (
    select 1 from public.production_skill_versions
     where id = p_skill_version_id and user_id = auth.uid()
  ) then
    raise exception 'skill version not found';
  end if;
  insert into public.effect_presets (
    user_id, slug, name, version_number, skill_version_id, code_ref,
    params_schema, params_defaults, status, is_current, changelog
  )
  select auth.uid(), c.slug, c.name, 1, p_skill_version_id, c.code_ref,
         c.params_schema, '{}'::jsonb, 'draft', false, 'synced from the repo catalog'
    from public.effect_catalog c
   where not exists (
     select 1 from public.effect_presets e
      where e.user_id = auth.uid() and e.slug = c.slug and e.version_number = 1
   );
  get diagnostics inserted = row_count;
  return jsonb_build_object(
    'inserted', inserted,
    'catalog', (select count(*) from public.effect_catalog)
  );
end $$;

revoke all on function public.sync_effect_presets(uuid) from public, anon;
grant execute on function public.sync_effect_presets(uuid) to authenticated, service_role;
