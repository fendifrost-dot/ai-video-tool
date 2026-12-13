# Scene continuity: the same place and props in every shot

**Answer.** A place or prop that recurs (the terrace, the weapon racks, the cushion, the gate) is the same objects in every
shot. Each one is a continuity entity in AVT with one anchor picture; every shot that shows it points at its key; every
Seedance send carries the anchor picture with fixed words. Before a plate is posted, its recurring props are compared
with the anchor picture side by side, and a plate that breaks it is re-rolled, not posted.

## His words

Fendi, 13 Dec 2026, about 4:30 AM CT, chat with Claude, after he saw the weapons on the racks change between C18 and C19:
"What's the purpose of building a scene if we weren't going to make sure scene continuity wasn't respected. Build the fix
inside AVT for scene continuity please and recreate those scenes." And: "You should have taken a look to see which scenes
make sense to re render for the mismatch weapons so we can preserve continuity if we have a few matching weapons that
would have been a good starting point".

## What changed in AVT

- `montage-shot` (continuous and guided sends) reads the shot's `continuity.location` and `continuity.props` (the board's
  override first, then the spec) and sends each entity's picture after the caller's own pictures: its approved asset,
  else the first of its references. The words come from the entity's name, description and constraints.
- The dry run lists `continuity.used` (key, asset, path) and `continuity.skipped` with the reason (no entity, no picture,
  a lighting entity, the primary artist, no room). The job settings record `continuity` (key and asset) for every send.
- Recurring people are sent the same way from `continuity.characters` (13 Dec 2026): one anchor picture per character,
  worded as the same person in every shot. The rule and its checks: [`CHARACTER_CONTINUITY.md`](CHARACTER_CONTINUITY.md).
  How a slot is rolled, read and cut from the good stretches of its rolls:
  [`../recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md).
- Before this, only the lighting entity was read. Seedance redrew the racks from the place still alone, and they changed
  shot to shot (Meditate: C6, C7, C19, D3 with leaf-head spears; C5, C13a, B1, C3, E12 with the still's spears,
  crescent halberds, glaives and trident).

## How to keep a scene continuous

1. Pick the anchor by the majority: line up the recurring prop across every shot that shows it, keep the version most
   shots (and any shot he approved) already share, and re-render only the shots that break it.
2. Put that picture on the entity (`reference_asset_ids[0]`, or `approved_asset_id` once he approves it).
3. Point every shot that shows the prop at its key (`spec_json.continuity.props`, `location`).
4. Read the dry run: `continuity.used` must list the entity. A send from the Higgsfield plan carries the same prompt and
   pictures the dry run printed.
5. Before posting a plate: its first frame beside the anchor picture, props compared, said in the post.

## Proof

PR adding `continuityPicturesOf` to `supabase/functions/montage-shot/index.ts` with its tests in
`handler.guide.test.ts` ("scene continuity").
