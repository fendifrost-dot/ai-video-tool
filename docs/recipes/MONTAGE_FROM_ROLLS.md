# Montage from rolls: roll, read, log the good frames, cut the slot from them

**Use it when:** a generated slot (a fight, a crowd, a place with its people) is rendered on Seedance through
`montage-shot`, and above all when a render comes back stale, sliding, frozen, or with a character or prop that
changed. Companion rules: [`../rules/CHARACTER_CONTINUITY.md`](../rules/CHARACTER_CONTINUITY.md),
[`../rules/SCENE_CONTINUITY.md`](../rules/SCENE_CONTINUITY.md),
[`../rules/CHECK_GENERATIONS_FOR_REALISM.md`](../rules/CHECK_GENERATIONS_FOR_REALISM.md).

## His words

Fendi, 13 Dec 2026, chat with Claude (the clock time was not recorded):

- "Regenerate at least 2x before changing prompt and up to 5x to get desired results. Use montage technique to dial
  shots in ... If we can take 2-3 renders that give us something good let's put it together and run with it." (The
  words he wrote where the "..." stands were not carried into this page.)
- "tighten up your character continuity process in AVT and render methodology should also be added into AVT so bad
  renders can get chopped into good renders if we have enough and we aren't saying character continuity vaguely."
- His direction the same day, as relayed to the agent who wrote this page (not his exact sentence): two neighbouring
  slots from one starting point (for example F5 and F6) are one generation cut in two, or a generation and its
  continuation, never two separate generations of the same setup.

## The steps

### 1. Before the first roll

- The shot's model is on the approved map ([`../_shared/HARD_RULES.md`](../_shared/HARD_RULES.md), "Models and his
  likeness"). Rolls on the approved map go without a per-send ask; each one is still dry-run, quoted and logged in the
  video's ledger.
- The dry run lists every recurring place, character and prop under `continuity.used`. Anything under
  `continuity.skipped` is fixed first, or the shot does not claim that continuity
  ([`../rules/CHARACTER_CONTINUITY.md`](../rules/CHARACTER_CONTINUITY.md)).

### 2. Neighbouring slots that share a setup are one generation

Two slots side by side that start from the same setup (same place, same camera start, same people, one continuous
action, as F5 into F6) are never two separate generations: the two would not match at the cut.

- **One generation across both, cut in two** at the slot boundary. A continuous take runs 4 to 15 s
  (`CONTINUOUS_MAX_SECONDS` in `supabase/functions/_shared/continuousPrompt.ts`), so two slots that add up to 15 s or
  less are one send. Write the action for the whole length, with the beat where the second slot begins.
- **Longer than 15 s together:** a generation and its continuation, the second picking up where the first ends.
  `montage-shot` has no last-frame input today; how the continuation is sent is decided with him and is not yet a
  verified route. Never two fresh generations of the same setup.

### 3. Roll at least twice before changing the prompt, up to five times

- **At least 2 rolls on the same prompt and the same inputs** before a word is changed. One roll is luck, good or bad;
  one roll is never judged and posted as the shot.
- **Up to 5 rolls per slot** to get the result. The rolls of one prompt may be sent together.
- **A fault that comes back on both rolls of one prompt** has its cause found before the prompt is changed (the guide,
  the place still, the action words, a continuity picture; Meditate ledger, Mistakes table, row 4, 12 Dec 2026: the C5 mountains came
  from the guide's backdrop, not the words). Then change one thing and roll twice again.
- After 5 rolls without enough good frames to cut the slot, stop and tell him what each roll gave, with the logged
  ranges. This replaces the agent's earlier "two re-rolls, then tell him" limit.

### 4. Read every roll, every second frame

Cut each roll to frames and read every second frame, each moving figure large enough to see its legs
([`../rules/CHECK_GENERATIONS_FOR_REALISM.md`](../rules/CHECK_GENERATIONS_FOR_REALISM.md)). Read for:

- **glide:** a figure whose place changes while its pose does not (check the ground behind it: a camera move is not a
  glide);
- **lockstep:** figures moving in step or in one line ([`../PROBLEM_INDEX.md`](../PROBLEM_INDEX.md));
- **statues:** a figure frozen in place, a fight where some fighters stand still;
- **props against their anchors:** racks, weapons, cushion, gate, the same objects and number as the anchor picture;
- **characters against their anchors:** face, skin tone, build, hair, clothes, weapon, one line per character;
- the faults already on record: wounds or red on cloth, an object hanging from nothing, a surface that is not its
  material, the distant mountains at native size.

### 5. Log each roll's usable frames on its asset

Every roll is filed in AVT, used or not, and its clean stretches are written on its `project_assets` row:

```json
"metadata_json": {
  "usable_ranges": [
    { "from": 1, "to": 36, "note": "guards run in, real strides, racks match the anchor" },
    { "from": 61, "to": 97, "note": "third man drops in and runs; captain matches his anchor" }
  ]
}
```

- `from` and `to` are frame numbers of that file, **1-based and inclusive**, at the clip's own frame rate.
- `note` says what is in the stretch and what was checked (realism, characters, props).
- A roll that was read and has nothing usable gets `"usable_ranges": []` and a note in `notes` saying why, so "not
  read" and "nothing usable" are not the same empty field.
- Write it through AVT: `avt_select` the row, add `usable_ranges` to the metadata it already has, `avt_update` with the
  whole `metadata_json` (the update replaces the column; never drop the bucket, sha256 or duration already in it).
- Before buying a new roll for any slot, look through the logged ranges of the video's earlier rolls first.

### 6. Cut the slot from the best stretches of 2 or 3 rolls

- Pick the best stretches across the rolls of that slot. Two or three rolls that each give something good are enough
  to cut the slot; that is the montage technique, not a fallback.
- Cut on matching action: the same camera direction, the motion carried across the cut, on the song's beats. The
  characters and props must match their anchors on both sides of every cut.
- Build the slot in AVT (the in-app editor, [`IN_APP_EDITOR.md`](IN_APP_EDITOR.md)), from the raw renders, encoded once
  ([`RECUT_FROM_RAW_RENDERS.md`](RECUT_FROM_RAW_RENDERS.md)).
- File the cut slot on the shot with `metadata_json.derived_from` naming each roll's asset id and the ranges taken.

### 7. Post

The cut slot with the song at its slot. The post lists each roll (asset, ranges used), the realism read (which frames,
which figures), and one continuity line per character and prop against its anchor.

## Never

- One roll judged and posted as the shot.
- A changed prompt after a single roll.
- Two separate generations of one setup for two neighbouring slots.
- A roll thrown away without its usable ranges logged.
- "Character continuity" claimed for a shot whose dry run did not send the character's picture.

## The agent's reading (not his words)

- "At least 2x before changing prompt" is read as two rolls on identical words and inputs; "up to 5x" as five rolls
  per slot in all.
- Reading every second frame, the `usable_ranges` field and its shape, and cutting in the AVT editor are the agent's
  way of putting "bad renders can get chopped into good renders" into AVT.
