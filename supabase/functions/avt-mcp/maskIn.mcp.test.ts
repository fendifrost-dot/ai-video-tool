import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLE_NOTES, TOOLS } from "./contract.ts";
import { KNOWN_TABLES } from "./catalog.generated.ts";
import { MASK_IN_TOOLS, MASK_IN_TOOL_NAMES, runMaskInTool } from "./maskInHandlers.ts";
import { acceptMaskIn, maskInMatchesJob, maskInSceneSet } from "../_shared/maskInJob.ts";
import { MASK_IN_FINISH, MASK_IN_MATCH_LINE, MASK_IN_MATCH_NOT_MEASURED, MASK_IN_RELIGHT_LINE, MASK_IN_SHADOW_BASE_LIMITS } from "../_shared/maskIn.ts";
import { SHOT_ID } from "../../../workers/blender/__fixtures__/shotGuideReport.mjs";

// one real run's `complete` body on synthetic media, kept by workers/blender/maskInJob.test.ts
const kept = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBody.json", "utf8")) as { spec: Row; plateAssetId: string; options: Row; maskIn: Row };

const PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
const OTHER_PID = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc4";
const GUIDE = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a21";
const MASK = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a31";
const OLDER = "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a32";
const JOB = "19da2f19-52db-40c0-9a71-68acea0580e5";
const PLATE = kept.plateAssetId;

type Row = Record<string, unknown>;

/** A user client over fixed tables. It records what was selected and which doors were called, in order. */
function fakeUser(tables: Record<string, Row[]>, rpcResult: { data: unknown; error: { message: string } | null } = { data: JOB, error: null }) {
  const calls: { fn: string; args: Row }[] = [];
  const selects: { table: string; columns: string; limit: number | null; eq: [string, unknown][] }[] = [];
  const user = {
    calls,
    selects,
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const seen = { table, columns: "", limit: null as number | null, eq: [] as [string, unknown][] };
      selects.push(seen);
      const q = {
        select: (columns: string) => ((seen.columns = columns), q),
        eq: (key: string, value: unknown) => {
          seen.eq.push([key, value]);
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        in: (key: string, values: unknown[]) => {
          rows = rows.filter((r) => values.includes(r[key]));
          return q;
        },
        order: (key: string, opts: { ascending: boolean }) => {
          rows = [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])) * (opts.ascending ? 1 : -1));
          return q;
        },
        limit: (n: number) => {
          seen.limit = n;
          rows = rows.slice(0, n);
          return q;
        },
        maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
        then: (resolve: (v: { data: Row[]; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
      };
      return q;
    },
    async rpc(fn: string, args: Row) {
      calls.push({ fn, args });
      return rpcResult;
    },
  };
  return user;
}

const spec = kept.spec;
const bound = maskInMatchesJob({ id: MASK, guide_id: GUIDE, shot_id: SHOT_ID, spec_revision: 2, plate_asset_id: PLATE, options: {}, status: "rendering", job_id: JOB }, JOB);
if (!bound.ok) throw new Error(bound.error);
const accepted = acceptMaskIn(kept.maskIn, spec, bound);
if (!accepted.ok) throw new Error(accepted.error);
// the report as the worker API keeps it, with where its files were filed
const report = {
  ...accepted.value.report,
  outputs: {
    bucket: "project-exports",
    clip: { path: "u/p/guides/g/mask-ins/j/mask_in.mp4", asset_id: "00000000-0000-4000-8000-0000000000a1" },
    report: { path: "u/p/guides/g/mask-ins/j/report.json" },
    stills: [{ label: "head_closest", frame: 6, path: "u/p/guides/g/mask-ins/j/still_head_closest.png", asset_id: "00000000-0000-4000-8000-0000000000a2" }],
    song_copy_asset_id: "00000000-0000-4000-8000-0000000000a3",
  },
};
const guideRow = { id: GUIDE, project_id: PID, name: "B1 push in", spec, spec_revision: 2, shot_id: SHOT_ID };
const plateRow = { id: PLATE, project_id: PID, asset_type: "generated_clip" };
const maskRow = { id: MASK, project_id: PID, guide_id: GUIDE, spec_revision: 2, shot_id: SHOT_ID, plate_asset_id: PLATE, options: {}, status: "complete", error: null, job_id: JOB, clip_path: "u/p/guides/g/mask-ins/j/mask_in.mp4", report, created_at: "2026-12-10T12:00:00Z", updated_at: "2026-12-10T12:09:00Z" };
const olderRow = { ...maskRow, id: OLDER, status: "rendering", clip_path: null, report: null, job_id: "00000000-0000-4000-8000-0000000000bb", guide_id: "7d1b3f0e-52a4-4a0e-9a53-0f6f5c1f6a99", created_at: "2026-12-10T09:00:00Z" };
const jobRow = { id: JOB, status: "complete", progress: 1, error: null };
const tables = () => ({ shot_guides: [guideRow], project_assets: [plateRow], mask_ins: [maskRow, olderRow], edit_renders: [jobRow] });

describe("mask-in mcp tools", () => {
  it("are on the server's list, say what a mask-in is, what it costs and what it cannot do, and their table is known", () => {
    expect(MASK_IN_TOOL_NAMES).toEqual(["queue_mask_in", "mask_in_get"]);
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(MASK_IN_TOOL_NAMES));
    for (const tool of MASK_IN_TOOLS) {
      expect(tool.description).toMatch(/\$0/);
      expect(tool.description).toMatch(/not the final picture/);
      // named for what it is: a flat card over a plate, never a 3D figure, never an approval
      expect(tool.description).toMatch(/flat take card/);
      expect(tool.description).not.toMatch(/is approved|verified|photoreal/i);
      expect(tool.description.replace(/not a 3D figure/g, "")).not.toMatch(/3D/);
      expect(tool.description).not.toMatch(/frames_dir|\/Volumes|on the Studio already|a folder of/);
    }
    const [queue, get] = MASK_IN_TOOLS;
    expect(queue.inputSchema.required).toEqual(["project_id", "guide_id", "plate_asset_id"]);
    expect(queue.description).toMatch(/\$0, no generation, no paid call\. No model touches him and nothing of him is generated\. His take is resampled once by this job \(the card pass\)\./);
    // the sky numbers and the three gains each come as a set on a matched render, and a relight's new report lines are said
    expect(queue.description).toMatch(/The sky numbers come as a set: with no sky colour on the render the sky is taken from the record whole/);
    expect(queue.description).toMatch(/The three gains come as a set too: one of them given on the render counts as the gain given, nothing is worked out from the plate, and the other two come from the record \(or 1\)\./);
    expect(queue.description).toMatch(/A pass whose frame count or frame rate is not his take's stops the job in words\./);
    expect(queue.description).not.toMatch(/cannot pump/);
    // what the outline step and the card pass do, in the words a person reads; the measured numbers with them
    expect(queue.description).toMatch(/edge pixels take the colour of his own neighbouring pixels/);
    expect(queue.description).toMatch(/His take is sized and positioned to follow the camera, which resamples it once \(linear\)\. Measured on stripes at 1:1: on the pixel grid his pixels come through to within 1 of 255 levels \(it keeps 99% of detail 1 pixel wide\); half a pixel off the grid it keeps 0% of detail 1 pixel wide, 71% of 2 pixels and 87% of 4\. Shown between 0\.75 and 1 of its own size, detail finer than the frame's pixels can shimmer as the card moves, and sharpness can breathe as a move crosses 1:1\. The picture is the guide's size and no larger\./);
    // it claims no more of the filter than was measured
    expect(queue.description).not.toMatch(/does not alias|narrowest/);
    for (const tool of MASK_IN_TOOLS) expect(tool.description).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat|his own take/i);
    // a take at another rate, and a file that names no colour matrix
    expect(queue.description).toMatch(/a take that is not 24 frames a second stops the job in words, unless options\.take_frame_map is "index"/);
    expect(queue.description).toMatch(/names no colour matrix is decoded as BT\.709 when it is 720 pixels high or more/);
    expect(JSON.stringify(queue.inputSchema)).toMatch(/take_frame_map: \\"index\\" \(only for a take that is not 24 fps\)/);
    expect(queue.description).toMatch(/exactly one take_card person/);
    // the plate is paired by frame number, and what is refused is said
    expect(queue.description).toMatch(/paired to the guide BY FRAME NUMBER, never by clock/);
    expect(queue.description).toMatch(/resized once with ffmpeg's bicubic scaler \(no model, no upscaler\)/);
    expect(queue.description).toMatch(/a plate shorter than the guide is refused in words \(it is never held, looped or stretched\)/);
    expect(queue.description).toMatch(/a plate that is not 24 frames a second is refused unless options\.frame_map says how to pair it \("index" or "nearest"/);
    // the finish's numbers are the chain's, each can be set, none is a rule
    expect(queue.description).toMatch(/edge_colour 3 \(0 to 12\), edge_tween 6 \(0 to 24\), wrap 0\.15 \(0 to 0\.15\), grain 1\.7 \(0 to 8\), grain_size 0\.9 \(0\.3 to 3\), vignette 0 \(0 to 0\.6\); 0 switches a step off, and none is a rule/);
    expect(queue.description).toMatch(/edge_tween is recorded and NOT applied/);
    expect(queue.description).toMatch(/No median, hold, freeze or re-key of the matte, and nothing done to it at all unless matte_floor or matte_ceiling is moved/);
    // the two matte numbers are said for what they are: the whole outline, only when asked, never one place, a test
    expect(queue.description).toMatch(/firm the soft edge of his matte, ONLY when asked: matte_floor 0 \(0 to 0\.4\) and matte_ceiling 1 \(0\.5 to 1\)\. Left at 0 and 1 the matte is used as it came/);
    expect(queue.description).toMatch(/on his WHOLE outline and on every frame by itself/);
    expect(queue.description).toMatch(/It is NOT a touch-up of one place, it does nothing across time, and it does not repair a matte that is wrong in shape/);
    expect(queue.description).toMatch(/A result made with it is a TEST until the owner judges it/);
    // the five plate numbers: on the plate only, off unless asked, the chain's numbers and c16's shadow said as other shots' numbers, the shadow's caster and limits said
    expect(queue.description).toMatch(/Five more numbers of the finish change the PLATE, and each ONLY when asked\. The scene to his white: scene_gain_r 1 \(0\.2 to 2\), scene_gain_g 1 \(0\.2 to 2\), scene_gain_b 1 \(0\.2 to 2\)/);
    expect(queue.description).toMatch(/The chain's own numbers \(0\.701, 0\.724, 0\.679\) were read off the Blender terrace plate, not off a generated plate: no number is a rule/);
    expect(queue.description).toMatch(/shadow 0 \(0 to 0\.9\) is the share of the sun's light his shadow takes off the plate at its darkest \(0\.72 was the look on the earlier c16 shot, shadow at 0\.28 of lit; it is that shot's number, not a rule\), and shadow_soft 4 \(0 to 12\) is the sun's width in degrees/);
    expect(queue.description).toMatch(/lit by the sun of the set's plan \(sky\.sun; a plan with no sun stops the job in words\)/);
    expect(queue.description).toMatch(/on ONE flat ground plane at the height of his contact \(the bottom of the lowest solid row of his matte on his card, the median over the shot\)/);
    expect(queue.description).toMatch(/The guide's set and its stand-ins are not built in that pass/);
    expect(queue.description).toMatch(/the ground plane's height and how it was found/);
    expect(queue.description).not.toMatch(/plain set|casting none of its own/);
    expect(queue.description).toMatch(/it turns at most 90 degrees and his left stays his left; the turn grows with height about the upright line through the middle of the lowest band of his matte \(the median over the shot\) and his base is not turned, so his shadow starts at his base along its width\./);
    expect(queue.description).toMatch(/\(3\) the plate's own light is whatever the generator drew and can disagree with the set plan's sun/);
    expect(queue.description).toMatch(/\(1\) it falls on one flat ground plane at the height of his contact, seen through the guide's camera\. It does not climb a wall, a step or anything else, and it does not know what the plate drew on its floor\./);
    expect(queue.description).toMatch(/\(4\) the guide's set and its stand-in people are not in this pass: nothing of them receives his shadow or casts one\./);
    expect(queue.description).toMatch(/What these numbers do to him: It changes the plate\. Nothing is done to his take's pixels inside the core of his matte \(the proof\); at his soft edge and in the wrap band the picture is a mix of him and the plate as finished, as it always is\./);
    expect(queue.description).not.toMatch(/His shadow on the plate's floor|never him|not touched/);
    expect(queue.description).toMatch(/The caster is his front outline turned to face the sun: an approximation of his shape from the sun's side, not his true side outline/);
    expect(queue.description).toMatch(/followed the guide's camera only approximately, so it can sit slightly off the plate's floor/);
    expect(queue.description).toMatch(/nothing else of the plate casts onto him, and he takes no light from it/);
    expect(queue.description).toMatch(/A result made with any of them is a TEST until the owner judges it/);
    // the five sky numbers: on the plate only, off unless asked, a colour as all three or none, what is measured and how, and what it is not
    expect(queue.description).toMatch(/Five further numbers of the finish also change the PLATE and never his take, ONLY when asked: they bring the plate's sky toward a colour you give, to match one plate's sky to another shot's\. sky_r, sky_g and sky_b \(each 0 to 1\) are that colour in sRGB: give all three, or none\./);
    expect(queue.description).toMatch(/sky_amount \(0 to 1\) is how much of the shift is applied: with a colour given and no amount it is 1, and at 0 the sky is left as it is\. sky_reach 26 \(8 to 60\) is how far from the plate's own sky colour the shift reaches/);
    expect(queue.description).toMatch(/once for the render the worker measures the plate's own sky colour, the middle colour of the smooth part of the top 30% of the plate on up to 5 plate frames \(the first, the middle and the last among them\)/);
    expect(queue.description).toMatch(/wholly within 0\.4 of the reach, falling smoothly to nothing at the reach, a difference in lightness counting 0\.25; the weight is blurred about 1\.5 px at 1080 wide/);
    expect(queue.description).toMatch(/It runs before the scene gain, before his shadow and before he is laid over the plate, and it reads nothing of him: with a scene gain on, the finished sky is the colour asked times the gain, not the colour asked\./);
    // the key is said for what it is: not an outline found frame by frame, and with an edge in colour where a band can show
    expect(queue.description).toMatch(/the weight is a rule on colour: it is not an outline found frame by frame\. The key does have an edge, in colour: where the plate's colour passes out of the reach the shift stops, and a band can show there\./);
    expect(queue.description).not.toMatch(/no edge of its own|no outline of its own|to flicker/);
    expect(queue.description).toMatch(/With a pale or grey sky, pale stone, white cloth and cloud are within the reach and move with it\. Look at the stills\. \(3\) parts of the sky further than the reach from its middle colour are not moved/);
    expect(queue.description).toMatch(/Where the sky grades out of the reach a band can show, and with a large shift its tones can reverse there\. Look at the sky from top to horizon\. \(4\) the plate's own sky colour is read once/);
    expect(queue.description).toMatch(/\(7\) it is a draft step: a test until the owner judges it\./);
    expect(queue.description).toMatch(/It warns, without stopping the job, when the shift is large beside the key's falloff \(a band can show where the sky grades out of the reach\) and when the plate's own sky is pale \(stone, white cloth and cloud of about its lightness are then within the reach\)\./);
    expect(queue.description).toMatch(/If under 2% of the pixels looked at are smooth, the plate has no sky to read: nothing of the plate is changed for it, the job goes on, and the report says so\./);
    expect(queue.description).toMatch(/Its limits: \(1\) it shifts colour\. It does not draw clouds, and it does not change the shape of the sky or of anything in it\. \(2\) the sky is found by its colour, not by its shape: anything else in the plate whose colour is within the reach of the sky's own/);
    expect(queue.description).toMatch(/leave this off for a shot with no sky\./);
    expect(queue.description).toMatch(/A result made with them is a TEST until the owner judges it\./);
    // the chain's own six numbers are listed without the plate's, the matte's or the sky's
    expect(queue.description).not.toMatch(/vignette 0 \(0 to 0\.6\), (matte_floor|scene_gain_r|sky_r)/);
    expect(queue.description).not.toMatch(/Reinhard|histogram|segmentation/i);
    expect((queue.inputSchema.properties.options as { description: string }).description).toMatch(/shadow, shadow_soft, sky_r, sky_g, sky_b, sky_amount, sky_reach, contact, shadow_base \}, matte_shapes: .* relight: \{ normal_asset_id, base_colour_asset_id, crop_x, crop_y, take_focal_px, and optionally camera_frame, self_shade, head_box, ratio, face_level, saturation, bounce, rim, rim_px, sky_colour, sun_colour, bounce_colour \}, match: true \| false \(take what is not given from the set's light record\), occluder: \{ matte_asset_id, feather, dilate \} \(a grey matte video of the PLATE made by the take-matte job.*\), note: /);
    // the occluder: what it is, that it is a model's matte of the plate, and that it is a test
    expect(queue.description).toMatch(/options\.occluder: \{ matte_asset_id, feather \(0 to 8 px, default 1\), dilate \(0 to 6 whole px, default 0\) \}/);
    expect(queue.description).toMatch(/the proof is taken there\. A test until the owner judges it\./);
    expect(queue.description).toMatch(/Nothing of the set is drawn in front of him, unless options\.occluder names a matte of the plate/);
    expect(queue.description).not.toMatch(/approved|verified/i);
    expect(queue.description).toMatch(/THE PROOF, and exactly what it is: the pre-grain frames as written, read back from disk, must equal the card pass's frames to the level \(0 of 255 apart\) on the deep core of his matte \(alpha 1, eroded past the reach of the outline finish; the erosion used is in the report\); a render that does not hold that is not filed\. It does not cover the card pass itself \(which resamples his take once\), the band at his outline the finish changes/);
    expect(queue.description).toMatch(/five stills/);
    expect(queue.description).toMatch(/that same crop with every pixel the outline step touched marked, a check picture/);
    expect(get.description).toMatch(/the most the written pre-grain frames, read back from disk, differ from the card pass's frames on the deep core of his matte/);
    expect(get.description).toMatch(/his_pixels: no model, resampled once by the card pass/);
    expect(queue.description).toMatch(/his head at the frame where his face is widest, cut from the frame and not resized: the outline check/);
    // its limit is said where it is offered
    expect(queue.description).toMatch(/it reads only while the camera stays near the card's front; it is not a 3D figure/);
    expect(queue.description).toMatch(/more than 20 degrees off the card's front/);
    expect(queue.description).toMatch(/Nothing of the set is drawn in front of him/);
    expect(queue.description).toMatch(/His take is not relit or graded to the plate by this job/);
    expect(get.inputSchema.required).toEqual(["project_id"]);
    expect(get.description).toMatch(/Read only/);
    expect(get.description).toMatch(/not selected, not approved and not the final picture/);
    expect(KNOWN_TABLES).toContain("mask_ins");
    expect(TABLE_NOTES.mask_ins).toMatch(/not a 3D figure/);
    expect(TABLE_NOTES.mask_ins).toMatch(/written only by queue_mask_in and the worker/);
  });

  it("queues a mask-in through the owner's door with a guide, a plate and the options, and nothing else", async () => {
    const user = fakeUser(tables());
    const options = { frame_map: "index", finish: { grain: 0 }, note: "first try" };
    const out = await runMaskInTool(user, "queue_mask_in", { project_id: PID, guide_id: ` ${GUIDE} `, plate_asset_id: PLATE, options, blender: "/bin/sh", path: "/Volumes/T7/x.mp4", status: "complete" });
    expect(user.calls).toEqual([{ fn: "queue_mask_in", args: { p_guide_id: GUIDE, p_plate_asset_id: PLATE, p_options: options } }]);
    expect(out).toMatchObject({ mask_in_id: MASK, job_id: JOB, guide_id: GUIDE, guide_name: "B1 push in", spec_revision: 2, shot_id: SHOT_ID, plate_asset_id: PLATE, card: "him", status: "queued", cost_usd: 0 });
    // the options as the render will run them: every finish number filled in
    expect((out as { options: Row }).options).toEqual({ frame_map: "index", finish: { ...MASK_IN_FINISH, grain: 0 }, note: "first try" });
    expect((out as { what_it_is: string }).what_it_is).toMatch(/one flat take card.*Not a 3D figure\.$/);
    expect((out as { next: string }).next).toMatch(/The result is a draft: not selected, not judged\.$/);
    // the guide and the plate are looked for in this project before the door is asked
    expect(user.selects.slice(0, 2).map((s) => [s.table, s.eq])).toEqual([
      ["shot_guides", [["id", GUIDE], ["project_id", PID]]],
      ["project_assets", [["id", PLATE], ["project_id", PID]]],
    ]);
    // no options is an empty record at the door
    const plain = fakeUser(tables());
    await runMaskInTool(plain, "queue_mask_in", { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE });
    expect(plain.calls[0].args.p_options).toEqual({});
  });

  it("queues a sky colour as it was given and shows it as the render will run it: the whole shift at the resting reach", async () => {
    const user = fakeUser(tables());
    const options = { finish: { sky_r: 0.748, sky_g: 0.782, sky_b: 0.821 } };
    const out = await runMaskInTool(user, "queue_mask_in", { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE, options });
    expect(user.calls[0].args.p_options).toEqual(options);
    expect((out as { options: Row }).options).toEqual({ frame_map: null, finish: { ...MASK_IN_FINISH, sky_r: 0.748, sky_g: 0.782, sky_b: 0.821, sky_amount: 1, sky_reach: 26 } });
    const refused = fakeUser(tables());
    const base = { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE };
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { finish: { sky_r: 0.7, sky_g: 0.8 } } })).rejects.toThrow(/options\.finish\.sky_r, sky_g and sky_b are one colour \(the colour the plate's sky is brought to\): give all three, or none/);
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { finish: { sky_amount: 0.5 } } })).rejects.toThrow(/options\.finish\.sky_amount is given and no sky colour is/);
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { finish: { sky_r: 0.7, sky_g: 0.8, sky_b: 0.8, sky_reach: 70 } } })).rejects.toThrow(/options\.finish\.sky_reach must be between 8 and 60/);
    expect(refused.calls).toEqual([]);
  });

  it("refuses options that do not pass, naming each, before the database is asked", async () => {
    const user = fakeUser(tables());
    const base = { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE };
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, options: { finish: { wrap: 0.5, choke: 1 }, hold: true } })).rejects.toThrow(/^The mask-in was not queued\. options\.hold is not an option of a mask-in.*options\.finish\.wrap must be between 0 and 0\.15\. options\.finish\.choke is not a number of the outline finish/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, options: { frame_map: "blend" } })).rejects.toThrow(/options\.frame_map must be one of index, nearest, or left out/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, options: JSON.stringify({ finish: {} }) })).rejects.toThrow(/options must be an object/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, plate_asset_id: "../plate.mp4" })).rejects.toThrow(/plate_asset_id must be a uuid/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, plate_asset_id: undefined })).rejects.toThrow(/plate_asset_id is required/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, guide_id: undefined })).rejects.toThrow(/guide_id is required/);
    await expect(runMaskInTool(user, "queue_mask_in", { ...base, project_id: "nope" })).rejects.toThrow(/project_id must be a uuid/);
    expect(user.calls).toEqual([]);
    expect(user.selects).toEqual([]);
  });

  it("refuses a guide or a plate that is not in this project, a guide without exactly one take card, and a plate that is not a video", async () => {
    const base = { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE };
    const other = fakeUser(tables());
    await expect(runMaskInTool(other, "queue_mask_in", { ...base, project_id: OTHER_PID })).rejects.toThrow("The mask-in was not queued. The shot guide was not found in this project.");
    const people = spec.people as Row[];
    const none = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, spec: { ...spec, people: people.filter((p) => p.kind !== "take_card") } }] });
    await expect(runMaskInTool(none, "queue_mask_in", base)).rejects.toThrow(/^The mask-in was not queued\. A mask-in lays one take card over a plate, and this guide has none\./);
    const two = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, spec: { ...spec, people: [...people, { ...people.find((p) => p.kind === "take_card"), name: "him2" }] } }] });
    await expect(runMaskInTool(two, "queue_mask_in", base)).rejects.toThrow(/this guide has 2\./);
    const elsewhere = fakeUser({ ...tables(), project_assets: [{ ...plateRow, project_id: OTHER_PID }] });
    await expect(runMaskInTool(elsewhere, "queue_mask_in", base)).rejects.toThrow(`The mask-in was not queued. The plate (plate_asset_id ${PLATE}) was not found in this project. A plate is a video asset of this project`);
    const still = fakeUser({ ...tables(), project_assets: [{ ...plateRow, asset_type: "reference_image" }] });
    await expect(runMaskInTool(still, "queue_mask_in", base)).rejects.toThrow(`The plate (plate_asset_id ${PLATE}) is not a video asset (it is reference_image).`);
    for (const user of [other, none, two, elsewhere, still]) expect(user.calls).toEqual([]);
    // what the door itself refuses is passed on in its own words
    const door = fakeUser(tables(), { data: null, error: { message: "this guide already has 40 mask-ins. Delete one you no longer need, then queue this one." } });
    await expect(runMaskInTool(door, "queue_mask_in", base)).rejects.toThrow(/already has 40 mask-ins/);
    await expect(runMaskInTool(fakeUser(tables(), { data: null, error: null }), "queue_mask_in", base)).rejects.toThrow(/no job id came back/);
  });

  it("says what the contact shadow, the relight and the match are, and queues a matched, relit mask-in as it was given", async () => {
    const queue = MASK_IN_TOOLS[0];
    // each is off unless a render asks, is said for what it is, and is a test
    expect(queue.description).toMatch(/contact 0 \(0 to 1\) lays a soft dark band on the plate directly under the lower outline of his matte, so he does not float\. Left at 0 nothing is laid\./);
    // his shadow carried up to his base: only when asked, only with a shadow, on its factor, under his matte's lowest pixel, and not from the light record
    expect(queue.description).toMatch(/carries his shadow up to his base, ONLY when asked and only with a shadow: shadow_base 0 \(0 to 0\.25\)\./);
    expect(queue.description).toMatch(/the floor between the two is given the darkest level his shadow reaches under it before it next lightens \(looked for within twice the most rows and two more under his base\), and the first rows of his shadow lighter than that are darkened to it too\./);
    expect(queue.description).toMatch(/The number is the most rows it is carried, as a share of his shown width on that frame \(the width of his whole matte on that frame, arms included, so the most rows move with his arms: size the number for the frame on which his matte is least wide\)/);
    expect(queue.description).toMatch(/It changes his shadow's factor before the plate is multiplied by it, and only under the lowest pixel of his matte in a column: the factor is changed at no pixel where his matte is 0\.5 or more, and nothing above his base, so light between an arm and his body stays\. In the written picture the plate is darker there, so his soft edge and, with the light wrap on, the band inside his outline that mixes in the plate show the darker plate, as with his shadow itself; the core of his matte \(the proof\) holds the card pass's pixels\./);
    expect(queue.description).toMatch(/\(beyond\), .* and so was not taken for his base \(higher\), and the frames on which nothing was carried between frames on which it was \(gaps\); each of the three is a warning\./);
    expect(queue.description).not.toMatch(/no pixel inside his matte|darkness his shadow has where it starts/);
    expect(queue.description).toMatch(/Left at 0 the factor is used as the pass wrote it\. It is not part of the set's light record/);
    for (const limit of MASK_IN_SHADOW_BASE_LIMITS as string[]) expect(queue.description).toContain(limit);
    // the outline finish's own list does not name it a second time
    expect(queue.description.split("shadow_base 0 (0 to 0.25)")).toHaveLength(2);
    expect(queue.description).toContain(MASK_IN_RELIGHT_LINE);
    expect(queue.description).toContain(MASK_IN_MATCH_LINE);
    expect(queue.description).toContain(MASK_IN_MATCH_NOT_MEASURED);
    expect(queue.description).toMatch(/a shot needs only: guide_id, plate_asset_id and options \{ match: true \}, plus options\.relight with its two passes when his take is not yet lit for the scene/);
    expect(queue.description).toMatch(/The scene gain: given on the render \(scene_gain_r, scene_gain_g, scene_gain_b\), it is used as given\. Not given, it is one number worked out for this plate after any sky shift/);
    expect(queue.description).toMatch(/a plate already darker than the scene is not brightened/);
    expect(queue.description).toMatch(/computed from the plate's sky and the scene's/);
    expect(queue.description).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    // the one-call path
    const NORMAL = "00000000-0000-4000-8000-0000000000e1";
    const BASE = "00000000-0000-4000-8000-0000000000e2";
    const base = { project_id: PID, guide_id: GUIDE, plate_asset_id: PLATE };
    const one = fakeUser(tables());
    const matched = (await runMaskInTool(one, "queue_mask_in", { ...base, options: { match: true } })) as Row;
    expect(one.calls).toEqual([{ fn: "queue_mask_in", args: { p_guide_id: GUIDE, p_plate_asset_id: PLATE, p_options: { match: true } } }]);
    expect(matched.matched).toMatch(/^Matched to the scene: the options above are as this call gave them\. Every look number it did not give is taken from the guide's set's light record when the Studio claims the job, and the scene gain is worked out from the plate's own sky/);
    // with the two passes: the door is asked with exactly what was given, and the answer shows the two fields it fills in
    const options = { match: true, relight: { normal_asset_id: NORMAL, base_colour_asset_id: BASE, crop_x: 40, crop_y: 30, take_focal_px: 320 }, finish: { contact: 0.4 } };
    const user = fakeUser(tables());
    const out = (await runMaskInTool(user, "queue_mask_in", { ...base, options })) as { options: Row; matched?: string };
    expect(user.calls[0].args.p_options).toEqual(options);
    expect(out.options).toEqual({ frame_map: null, finish: { ...MASK_IN_FINISH, contact: 0.4 }, relight: { ...options.relight, camera_frame: 1, self_shade: 1 }, match: true });
    // a render that does not ask says nothing of a match
    const plain = (await runMaskInTool(fakeUser(tables()), "queue_mask_in", base)) as Row;
    expect("matched" in plain).toBe(false);
    // refused before the door, each in words
    const refused = fakeUser(tables());
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { relight: { normal_asset_id: NORMAL } } })).rejects.toThrow(/options\.relight\.base_colour_asset_id must be the id of a project asset/);
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { relight: { ...options.relight, sun: [0, 1, 0] } } })).rejects.toThrow(/options\.relight\.sun is not a field of a relight/);
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { match: "yes" } })).rejects.toThrow(/options\.match must be true or false/);
    await expect(runMaskInTool(refused, "queue_mask_in", { ...base, options: { finish: { contact: 2 } } })).rejects.toThrow(/options\.finish\.contact must be between 0 and 1/);
    expect(refused.calls).toEqual([]);
    // the door's own refusal of a match with no light record is passed on word for word
    const none = fakeUser(tables(), { data: null, error: { message: "this render asks to match the scene (options.match) and the guide's set has no light record. Save one with set_light_save (the scene's sky colour, his shadow, the relight's look), or queue it without match." } });
    await expect(runMaskInTool(none, "queue_mask_in", { ...base, options: { match: true } })).rejects.toThrow(/the guide's set has no light record\. Save one with set_light_save/);
  });

  it("reads a matched, relit mask-in with its match record and the relight's account, the relight's per-frame numbers only when asked", async () => {
    const run = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyMatch.json", "utf8")) as { spec: Row; given: Row; light: Row; maskIn: Row };
    const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as Row;
    const row = { id: "m1", guide_id: GUIDE, shot_id: SHOT_ID, spec_revision: 2, plate_asset_id: PLATE, options: run.given, status: "rendering", job_id: JOB };
    const held = maskInMatchesJob(row, JOB);
    if (!held.ok) throw new Error(held.error);
    const set = run.spec.set as Row;
    const scene = maskInSceneSet({ id: set.id, name: "Meditate terrace", plan, plan_revision: set.plan_revision, light_match: run.light } as Parameters<typeof maskInSceneSet>[0], run.spec, held);
    if (!scene.ok) throw new Error(scene.error);
    const kept2 = acceptMaskIn(run.maskIn, run.spec, { ...held, options: scene.options, sun: scene.sun, match: scene.match });
    if (!kept2.ok) throw new Error(kept2.error);
    const stored = { ...maskRow, options: run.given, report: { ...kept2.value.report, outputs: report.outputs } };
    const one = (await runMaskInTool(fakeUser({ ...tables(), mask_ins: [stored] }), "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };   // deno-lint-ignore no-explicit-any
    const render = one.mask_in.render;
    expect(render.what_it_is).not.toMatch(/No model touches him/);
    expect(render.what_it_is).toMatch(/No model runs in this job and nothing of him is generated: his own pixels were multiplied by a smooth light ratio measured from his take and the scene's sun \(a test until the owner judges it\)/);
    expect(render.match).toMatchObject({ asked: true, gain: { rule: "computed", found: true } });
    expect(render.match.numbers.find((n: Row) => n.name === "scene_gain_r")).toMatchObject({ from: "computed from the plate's sky and the scene's" });
    expect(render.contact).toMatchObject({ applied: true, strength: 0.5 });
    expect(render.relight).toMatchObject({ asked: true, applied: true, sun: { words: "from behind him, 45 degrees up, a little to screen right" } });
    expect(render.relight).not.toHaveProperty("stats");
    // the short read keeps the ratio's largest change from frame to frame and leaves the per-frame means to with_frames
    expect(render.relight.frames).toHaveProperty("largest_change_pct");
    expect(render.relight.frames).not.toHaveProperty("mean");
    expect(render.relight.clipped).toHaveProperty("share_pct");
    expect(render.relight.sun.camera).toHaveProperty("card_angle");
    expect(render.relight.warnings[0]).toMatch(/^The crop's size \(200 by 440\) was taken from the pass's own picture/);
    // the things to know say the match in one line: where the numbers came from, the sun in words, what is not measured
    const lines = (render.warnings as string[]).join(" ");
    expect(lines).toMatch(/This render was matched to the scene\. From the set's light record: [^.]*shadow 0\.5/);
    expect(lines).toMatch(/Computed from the plate's sky and the scene's: scene_gain_r 0\.\d+, scene_gain_g 0\.\d+, scene_gain_b 0\.\d+\./);
    expect(lines).toMatch(/from behind him, 45 degrees up, a little to screen right as his take sees it/);
    expect(lines).toMatch(/which side a generated plate is lit from, and how hard its light is, are not measured and are still checked by eye\. It is a test until the owner judges it\./);
    expect(JSON.stringify(render)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    const full = (await runMaskInTool(fakeUser({ ...tables(), mask_ins: [stored] }), "mask_in_get", { project_id: PID, mask_in_id: MASK, with_frames: true })) as { mask_in: any };   // deno-lint-ignore no-explicit-any
    expect(full.mask_in.render.relight).toHaveProperty("stats");
    expect(full.mask_in.render.relight.frames).toHaveProperty("mean");
  });

  it("reads a mask-in that carried his shadow up to his base with its record, and every per-frame list only when asked", async () => {
    const run = JSON.parse(readFileSync("workers/blender/__fixtures__/maskInBodyShadowBase.json", "utf8")) as { spec: Row; plateAssetId: string; options: Row; sun: Row; maskIn: Row };
    const kept3 = acceptMaskIn(run.maskIn, run.spec, { plateAssetId: run.plateAssetId, options: run.options, sun: run.sun } as Parameters<typeof acceptMaskIn>[2]);
    if (!kept3.ok) throw new Error(kept3.error);
    const stored = { ...maskRow, options: run.options, report: { ...kept3.value.report, outputs: report.outputs } };
    const one = (await runMaskInTool(fakeUser({ ...tables(), mask_ins: [stored] }), "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };   // deno-lint-ignore no-explicit-any
    const said = one.mask_in.render.shadow_base;
    expect(said).toMatchObject({ asked: true, applied: true, share: 0.2, frames: 6, rows_most: 15, beyond: { frames: 0, columns_most: 0 }, higher: { frames: 0, columns_most: 0 }, gaps: { frames: 0, frames_list: [] } });
    // the short read leaves out every per-frame list: the rows, the pixels and the two counts of columns
    for (const key of ["rows", "px", "limits", "rule"]) expect(said).not.toHaveProperty(key);
    expect(said.beyond).not.toHaveProperty("columns");
    expect(said.higher).not.toHaveProperty("columns");
    expect(said.beyond.what).toMatch(/^on every frame, in how many columns of his base/);
    const full = (await runMaskInTool(fakeUser({ ...tables(), mask_ins: [stored] }), "mask_in_get", { project_id: PID, mask_in_id: MASK, with_frames: true })) as { mask_in: any };   // deno-lint-ignore no-explicit-any
    expect(full.mask_in.render.shadow_base).toMatchObject({ rows: [7, 7, 9, 11, 13, 15], beyond: { columns: [0, 0, 0, 0, 0, 0] }, higher: { columns: [0, 0, 0, 0, 0, 0] } });
    expect(full.mask_in.render.shadow_base.limits).toEqual(MASK_IN_SHADOW_BASE_LIMITS);
    // the stored report is not changed by the short read
    expect(((stored.report as Row).shadow as Row).base).toHaveProperty("rows");
    expect((((stored.report as Row).shadow as Row).base as Row).beyond).toHaveProperty("columns");
  });

  it("reads the project's mask-ins newest first, with the proof and the warnings and without the per-frame rows", async () => {
    const user = fakeUser(tables());
    const out = (await runMaskInTool(user, "mask_in_get", { project_id: PID })) as { mask_ins: Row[]; note: string | null };
    expect(out.mask_ins.map((m) => m.id)).toEqual([MASK, OLDER]);
    expect(out.note).toBeNull();
    expect(user.selects[0]).toMatchObject({ table: "mask_ins", limit: 20, eq: [["project_id", PID]] });
    // deno-lint-ignore no-explicit-any
    const [first, older] = out.mask_ins as any[];
    expect(first).toMatchObject({ guide_id: GUIDE, guide_name: "B1 push in", spec_revision: 2, shot_id: SHOT_ID, plate_asset_id: PLATE, status: "complete", note: null, job: { job_id: JOB, status: "complete", progress: 1 } });
    expect(first.render.words).toMatch(/^He is laid over the plate on 6 frames\. Proof: deep inside his matte \(alpha 1, eroded \d+ to \d+ px, past the outline finish's reach; \d+ pixels on 6 of 6 frames\) the pre-grain frames read back from disk differ from the card pass's frames by 0 of 255 levels;/);
    expect(first.render.proof_line).toMatch(/^Proof: deep inside his matte/);
    expect(first.render.his_pixels).toMatchObject({ model: "no model touches him and nothing of him is generated", resampled_times: 1 });
    expect(first.render.card_resample).toMatchObject({ interpolation: "Linear", times: 1, shown_px_per_take_px: { first: expect.any(Number), last: expect.any(Number) } });
    // the short read carries no row for every frame of the proof, the filter or the matte
    expect(Object.keys(first.render.card_resample)).not.toContain("filter_px");
    expect(Object.keys(first.render.proof)).not.toContain("erode_px");
    expect(first.render.proof).toMatchObject({ erode_px_least: expect.any(Number), erode_px_most: expect.any(Number), compared: expect.stringMatching(/^the written frame/) });
    expect(Object.keys(first.render.matte)).not.toContain("proof_core_px");
    expect(Object.keys(first.render.matte.cut_to_black)).not.toContain("px");
    expect(first.render.head_still.outline_touched).toMatchObject({ file: "still_head_closest_outline_touched.png" });
    expect(JSON.stringify(first.render)).not.toMatch(/redraw|repaint|rebuil|re-creat|recreat/i);
    expect(first.render.warnings).toEqual(accepted.value.warnings);
    expect(first.render.what_it_is).toMatch(/one flat card over a plate.*not selected, not judged, not the final picture\.$/);
    expect(first.render.proof).toMatchObject({ levels: 0, has_to_be: 0, pixels: accepted.value.proofPixels });
    expect(first.render).toMatchObject({ frames: 6, fps: 24, width: 720, height: 1280, song_copy_asset_id: "00000000-0000-4000-8000-0000000000a3", bucket: "project-exports" });
    expect(first.render.clip).toEqual({ path: "u/p/guides/g/mask-ins/j/mask_in.mp4", asset_id: "00000000-0000-4000-8000-0000000000a1" });
    // how the plate was paired and resized, and no row for every frame
    expect(first.render.plate).toMatchObject({ map: "index", tail_unused: 14, resize: { resized: true, from: [540, 960], to: [720, 1280], filter: "bicubic" } });
    expect(Object.keys(first.render.plate)).not.toContain("frames");
    expect(Object.keys(first.render.person)).not.toContain("quad_px");
    expect(Object.keys(first.render.person.take)).not.toContain("frames");
    expect(Object.keys(first.render.person.angle)).not.toContain("degrees");
    expect(Object.keys(first.render.person.face)).not.toContain("px");
    expect(first.render.person.face.first).toBeGreaterThan(0);
    expect(first.render.person.face.last).toBeGreaterThan(0);
    expect(first.render.head_still).toMatchObject({ resized: false });
    expect(first.render.camera).toBeUndefined();
    expect(JSON.stringify(first.render).replace(/not a 3D figure/gi, "")).not.toMatch(/3D/);
    // a mask-in that has not rendered says so by having no render
    expect(older).toMatchObject({ status: "rendering", render: null, guide_name: null });
    expect(older.job).toEqual({ job_id: "00000000-0000-4000-8000-0000000000bb", status: null, progress: null, error: null });
  });

  it("reads one mask-in, its per-frame rows only when asked, and a guide's own", async () => {
    // deno-lint-ignore no-explicit-any
    const one = (await runMaskInTool(fakeUser(tables()), "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };
    expect(one.mask_in.render.person.quad_px).toBeUndefined();
    // deno-lint-ignore no-explicit-any
    const full = (await runMaskInTool(fakeUser(tables()), "mask_in_get", { project_id: PID, mask_in_id: MASK, with_frames: true })) as { mask_in: any };
    expect(full.mask_in.render.plate.frames).toEqual([1, 2, 3, 4, 5, 6]);
    expect(full.mask_in.render.person.quad_px).toHaveLength(6);
    expect(full.mask_in.render.person.matte_box_px).toHaveLength(6);
    expect(full.mask_in.render.person.face.px).toHaveLength(6);
    expect(full.mask_in.render.person.angle.degrees).toHaveLength(6);
    expect(full.mask_in.render.camera.at).toHaveLength(6);
    // with_frames without a mask-in id is the short list
    // deno-lint-ignore no-explicit-any
    const listed = (await runMaskInTool(fakeUser(tables()), "mask_in_get", { project_id: PID, with_frames: true })) as { mask_ins: any[] };
    expect(listed.mask_ins[0].render.person.quad_px).toBeUndefined();
    await expect(runMaskInTool(fakeUser(tables()), "mask_in_get", { project_id: OTHER_PID, mask_in_id: MASK })).rejects.toThrow("mask-in not found in this project");
    const byGuide = (await runMaskInTool(fakeUser(tables()), "mask_in_get", { project_id: PID, guide_id: GUIDE })) as { mask_ins: Row[] };
    expect(byGuide.mask_ins.map((m) => m.id)).toEqual([MASK]);
    const none = (await runMaskInTool(fakeUser({}), "mask_in_get", { project_id: PID })) as { mask_ins: Row[]; note: string };
    expect(none).toMatchObject({ mask_ins: [], note: "no mask-in yet: queue_mask_in (guide_id, plate_asset_id) lays his take over a plate through a guide's camera" });
  });

  it("says when its job ended without finishing it, when the guide was saved again since, and when the plate is gone", async () => {
    const stranded = fakeUser({ ...tables(), mask_ins: [{ ...maskRow, status: "queued", report: null, clip_path: null }], edit_renders: [{ ...jobRow, status: "cancelled" }] });
    // deno-lint-ignore no-explicit-any
    const a = (await runMaskInTool(stranded, "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };
    expect(a.mask_in.note).toBe("the render job is cancelled and the mask-in was not finished: queue it again with queue_mask_in");
    expect(a.mask_in.render).toBeNull();
    const stale = fakeUser({ ...tables(), shot_guides: [{ ...guideRow, spec_revision: 3 }] });
    // deno-lint-ignore no-explicit-any
    const b = (await runMaskInTool(stale, "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };
    expect(b.mask_in.note).toBe("the guide has been saved again since (it is at revision 3; this mask-in is of revision 2): queue_mask_in lays him through the guide as it is now");
    expect(b.mask_in.render.frames).toBe(6);
    const gone = fakeUser({ ...tables(), mask_ins: [{ ...maskRow, plate_asset_id: null }] });
    // deno-lint-ignore no-explicit-any
    const c = (await runMaskInTool(gone, "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };
    expect(c.mask_in.note).toBe("the plate's asset has since been deleted; this record keeps what was rendered from it");
    // a failed mask-in shows no render, even if a report were left on the row
    const failed = fakeUser({ ...tables(), mask_ins: [{ ...maskRow, status: "failed", error: "the plate has 4 frames" }] });
    // deno-lint-ignore no-explicit-any
    const d = (await runMaskInTool(failed, "mask_in_get", { project_id: PID, mask_in_id: MASK })) as { mask_in: any };
    expect(d.mask_in).toMatchObject({ status: "failed", error: "the plate has 4 frames", render: null });
  });

  it("knows no other tool", async () => {
    await expect(runMaskInTool(fakeUser({}), "mask_in_delete", { project_id: PID })).rejects.toThrow("unknown tool mask_in_delete");
  });
});
