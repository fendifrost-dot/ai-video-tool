-- One effect catalog row: fire_sim, a real gas simulation (Blender Mantaflow) run by the native vfx job.
-- Class C (rendering, orchestration). Apply through Lovable on project qoyxgnkvjukovkrvdaiq after the PR merges.
-- Not with the Supabase CLI. Idempotent: a slug already in the catalog is not inserted again.
-- The row matches scripts/vfx/effect_catalog.json (scripts/vfx/sync_effect_presets.py --check).
--
-- Rollback: delete from public.effect_catalog where slug = 'fire_sim';

insert into public.effect_catalog (slug, name, family, code_ref, params_schema)
select 'fire_sim', 'fire sim', 'effect', 'scripts/vfx/fire_sim_job.py:run',
  '{"type":"object","additionalProperties":false,"required":["camera","emitters"],"properties":{"camera":{"type":"object"},"emitters":{"type":"array"},"floor_z":{"type":"number"},"wind":{"type":"array"},"quality":{"type":"string"},"light":{"type":"object"},"seed":{"type":"integer"},"height_m":{"type":"number"},"frames":{"type":"integer"},"grain":{"type":"string"},"matte":{"type":"boolean"}}}'::jsonb
where not exists (select 1 from public.effect_catalog where slug = 'fire_sim');
