-- Idempotent backfill: CMEW Verse 1 per-cut model choices.
-- Project 8e30f156-1a5e-40a1-9600-43f0ba07e3a2 only. Does not touch other projects.
-- Apply in Lovable's SQL editor AFTER 20270101120000_generation_model_choice_cuts.sql.
-- Do not use the Supabase CLI. Does not generate. Does not delete existing choice rows.
--
-- Existing rows keep their ids. Each listed choice gets section "Verse 1",
-- its cut_key, the owner-routing backup, and status active.
-- Cut 03 had no choice row: this inserts a hold with no approved model.
-- Backups are stored on backup_model and are not approved to run. A paid
-- call may use a backup only after that backup is recorded as its own
-- active row for the same cut.
--
-- Safe to re-run: updates match project, shot, id prefix and expected primary
-- model; the hold insert runs only when cut 03 has no current row.

-- V1-01 cd65e932, choice 476f09b1, cut 02, Seedance 2.5 ref, backup Runway seedance2_5.
update public.generation_model_choices
set section = 'Verse 1',
    cut_key = '02',
    backup_model = 'seedance2_5',
    status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = 'cd65e932-5543-4354-a2b5-77112a110233'
  and id::text like '476f09b1%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

-- V1-02 ab035b2c: 04 Kling, 05 Seedance, 06 Kling, 07 Seedance.
update public.generation_model_choices
set section = 'Verse 1', cut_key = '04', backup_model = 'seedance-2.5-reference', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = 'ab035b2c-cd68-4c71-af78-cdbdc959ddb2'
  and id::text like '9edea2d4%'
  and model = 'kling-4.0-i2v'
  and superseded_at is null;

update public.generation_model_choices
set section = 'Verse 1', cut_key = '05', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = 'ab035b2c-cd68-4c71-af78-cdbdc959ddb2'
  and id::text like '49a512ef%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

update public.generation_model_choices
set section = 'Verse 1', cut_key = '06', backup_model = 'seedance-2.5-reference', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = 'ab035b2c-cd68-4c71-af78-cdbdc959ddb2'
  and id::text like '0c442953%'
  and model = 'kling-4.0-i2v'
  and superseded_at is null;

update public.generation_model_choices
set section = 'Verse 1', cut_key = '07', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = 'ab035b2c-cd68-4c71-af78-cdbdc959ddb2'
  and id::text like '8ea1d09f%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

-- V1-03 6a74a4cc, choice ceac98e6, cut 08, Seedance, backup Kling.
update public.generation_model_choices
set section = 'Verse 1', cut_key = '08', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '6a74a4cc-b903-4855-8404-91366109432f'
  and id::text like 'ceac98e6%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

-- V1-04 80cb3072: 10 Seedance, 12 Kling.
update public.generation_model_choices
set section = 'Verse 1', cut_key = '10', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '80cb3072-f33d-4fe9-92a3-8f33eabc6cdb'
  and id::text like '2e36a69f%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

update public.generation_model_choices
set section = 'Verse 1', cut_key = '12', backup_model = 'seedance-2.5-reference', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '80cb3072-f33d-4fe9-92a3-8f33eabc6cdb'
  and id::text like '2ce5c5aa%'
  and model = 'kling-4.0-i2v'
  and superseded_at is null;

-- V1-05 908ba51b: 13 Seedance, 14 Seedance.
update public.generation_model_choices
set section = 'Verse 1', cut_key = '13', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '908ba51b-ec6d-449e-ae93-6fde5c5c7970'
  and id::text like 'b5a42971%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

update public.generation_model_choices
set section = 'Verse 1', cut_key = '14', backup_model = 'kling-4.0-i2v', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '908ba51b-ec6d-449e-ae93-6fde5c5c7970'
  and id::text like 'f536bb86%'
  and model = 'seedance-2.5-reference'
  and superseded_at is null;

-- V1-06 31470c78, choice 676c1702, cut 16, Kling, backup Seedance.
update public.generation_model_choices
set section = 'Verse 1', cut_key = '16', backup_model = 'seedance-2.5-reference', status = 'active'
where project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and shot_id = '31470c78-bede-4695-8318-844f72593fc8'
  and id::text like '676c1702%'
  and model = 'kling-4.0-i2v'
  and superseded_at is null;

-- V1-01 cut 03 is on hold with no existing choice row. The named routing is
-- Runway seedance2_5 primary and seedance-2.5-reference backup. status hold
-- refuses a paid call until Fendi takes the cut off hold.
insert into public.generation_model_choices (
  user_id, project_id, shot_id, model, job_kind, fendi_words, instructed_at, confirmed_by,
  section, cut_key, backup_model, status
)
select
  s.user_id,
  s.project_id,
  s.id,
  'seedance2_5',
  'motion',
  'We can start on the others and skip the runway shot until their system is back up.',
  '2027-01-01T08:07:00+00:00',
  'backfill-verse1-cut-hold',
  'Verse 1',
  '03',
  'seedance-2.5-reference',
  'hold'
from public.shots s
where s.id = 'cd65e932-5543-4354-a2b5-77112a110233'
  and s.project_id = '8e30f156-1a5e-40a1-9600-43f0ba07e3a2'
  and not exists (
    select 1
    from public.generation_model_choices c
    where c.project_id = s.project_id
      and c.shot_id = s.id
      and c.cut_key = '03'
      and c.superseded_at is null
  );
