# Character continuity: the same people in every shot, said exactly

**Answer:** every recurring character (a guard captain, the archer, the monks) is one continuity entity in AVT with one
anchor picture and a written description. Every shot that shows that person lists its key, and `montage-shot` sends
the anchor picture with fixed words on every send. Every plate is compared with the anchor before it is posted. A plate
whose character differs is re-rolled, not posted. "Character continuity" is never claimed for a shot whose dry run does
not list the character under `continuity.used`.

| | |
|---|---|
| Out | Saying a shot uses character continuity when no picture of that character was sent. A character described only in the action text. Posting a plate whose character differs from the anchor (another face, skin tone, build, hair, clothes or weapon). Two separate generations of one setup for two neighbouring slots (see [`../recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md)). |
| In use | A `character` entity per recurring person, with an anchor picture and a description. The shot's `spec_json.continuity.characters` (or the board's `override_json.continuity.characters`) lists its key. `montage-shot` sends the picture; the dry run proves it. Each plate is checked against the anchor before posting. |
| His words | "You can't say you are using character continuation and not using it." And: "tighten up your character continuity process in AVT and render methodology should also be added into AVT so bad renders can get chopped into good renders if we have enough and we aren't saying character continuity vaguely." |
| When and where | 13 Dec 2026, chat with Claude. The clock time was not recorded. |
| Stored in AVT as | Not yet saved as a `standing_rules` entry. Add it with `avt_project_rules_get` then `avt_project_rules_save` ([`README.md`](README.md), "Adding a rule"). |

## The rule

1. **One entity per recurring person.** A `continuity_entities` row of kind `character`, on the video's variation or the
   project, with:
   - `key`: what shots point at (`CAPTAIN`, `ARCHER`);
   - `name`: how the words name the person ("the guard captain");
   - `description`: build, skin tone, hair, clothes and weapon, in that order where they apply ("A tall lean man, dark
     brown skin, a shaved head, a grey robe with a red sash");
   - `constraints`: what never changes ("Carries one long straight-blade spear");
   - one anchor picture: `approved_asset_id` once he approves it, else `reference_asset_ids[0]`. A still, not a clip.
2. **Every shot that shows the person lists the key** in `spec_json.continuity.characters`. The board's
   `override_json.continuity.characters` replaces the spec's list when it is set. Props and the place are listed the
   same way ([`SCENE_CONTINUITY.md`](SCENE_CONTINUITY.md)).
3. **`montage-shot` sends it with every shot that lists it** (continuous and guided sends). Order after the caller's own
   pictures: the place, then the characters, then the props, so a full cap drops a prop before a person. The words:
   "`<name>`, the same person in every shot of this video (`<description>`; `<constraints>`): the same face, skin tone,
   build, hair, clothes and weapon as this picture shows, in every frame; never swapped for another person".
4. **The dry run is the proof.** `continuity.used` lists each character with its asset. `continuity.skipped` lists each
   one that was not sent and why: no entity with that key, no picture, a clip instead of a still, no room in the cap of
   8 pictures after the place. A skipped character is fixed (give it a picture, drop a caller picture) before the paid
   send, or the shot does not claim character continuity.
5. **Every plate is compared with the anchor before posting.** Each recurring person in the plate beside the anchor
   picture: face, skin tone, build, hair, clothes, weapon. Said in the post, one line per character.
6. **A plate whose character differs is re-rolled, not posted.** Good stretches of it are still logged for the montage
   ([`../recipes/MONTAGE_FROM_ROLLS.md`](../recipes/MONTAGE_FROM_ROLLS.md)).

## What is not sent this way

- **Him.** A character entity with `cast_role` `primary_artist` is skipped with its reason: his likeness comes from his
  face pictures (`character_features`) and his takes, never from a still on an entity
  ([`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md), "Models and his likeness").
- **Lighting entities.** A lighting state is read as words from `continuity.lighting`, as before; listed as a
  character or a prop it is skipped with its reason.

## Evidence

- **VERIFIED, the code.** `continuityKeysOf` and `continuityPicturesOf` in
  [`../../supabase/functions/montage-shot/index.ts`](../../supabase/functions/montage-shot/index.ts). Tests in
  `supabase/functions/montage-shot/handler.guide.test.ts`, block "scene continuity (Fendi, 13 Dec 2026)": a character
  sent with its words, the board's list replacing the spec's, the spec's list used when the board names none, the
  primary artist and a lighting entity skipped with reasons, and the cap case (a character with no room is listed as
  skipped).
- **OBSERVED, before this.** `montage-shot` sent only locations and props as pictures. A character entity a shot
  pointed at was skipped ("only locations and props are sent as pictures here"), so a character's look rode on the
  action text alone.

## The agent's reading (not his words)

- The order (characters before props) and the words sent with the picture are the agent's.
- The primary-artist skip applies his standing likeness rule; he did not say it on 13 Dec.
