// A shot guide's spec and the report a render of it would write, for tests. Nothing here is rendered: the
// numbers are worked out from the spec the way shot_guide.py's report lays them out (straight lines between the
// camera's keys), so a test can change one of them and see it refused.
export const SET_ID = "00000000-0000-4000-8000-0000000000aa";
export const SHOT_ID = "00000000-0000-4000-8000-0000000000bb";
/** The take card's two assets: a video of the take and a video of its matte. */
export const TAKE_ID = "00000000-0000-4000-8000-0000000000c1";
export const MATTE_ID = "00000000-0000-4000-8000-0000000000c2";
export const TAKE_SHA = "c1".repeat(32);
export const MATTE_SHA = "c2".repeat(32);

/** The same guide, leaving the named top-level objects of its set's plan out of its own render. */
export const leavingOut = (names, spec = guideSpec()) => ({ ...spec, set: { ...spec.set, leave_out: names } });

/** The book that slides off a stack and falls (CMEW CO-03), and the stack it leaves, as a guide's props. */
export const guideProps = () => [
  { name: "book", kind: "box", size: [0.16, 0.24, 0.04], colour: [0.35, 0.18, 0.08], path: [{ frame: 3, at: [0.2, 0.3, 1.25] }, { frame: 6, at: [0.35, 0.3, 1.2], rotate: [0, 25, 0] }, { frame: 10, at: [0.6, 0.1, 0], rotate: [0, 0, 40] }], note: "slides off the top and falls" },
  { name: "stack", kind: "box", size: [0.17, 0.25, 0.16], at: [0.2, 0.3, 1.09], rotate: [0, 0, 5] },
];

/** The same guide with props. */
export const withProps = (props = guideProps(), spec = guideSpec()) => ({ ...spec, props });

export const guideSpec = (over = {}) => ({
  version: 1,
  name: "B1 push in",
  set: { id: SET_ID, plan_revision: 3 },
  shot_id: SHOT_ID,
  frames: 12,
  camera: {
    keys: [
      { frame: 1, at: [0, 3.8, 0.5], look_at: [0, 0.38, 0.7], focal: 24 },
      { frame: 12, at: [-1, 2, 0.9], look_at: [0, 0.38, 0.9], focal: 40 },
    ],
  },
  people: [
    { name: "him", kind: "take_card", at: [0, 0.38, 0.11], heading: 180, height: 1.2, take_asset_id: TAKE_ID, matte_asset_id: MATTE_ID, start_frame: 40, count: 10 },
    { name: "guard", kind: "stand_in", at: [2, 1, 0], heading: 30, height: 1.8 },
    { name: "walker", kind: "stand_in", path: [{ frame: 1, at: [-3, 2, 0] }, { frame: 12, at: [3, 2, 0], heading: 90 }] },
  ],
  ...over,
});

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const unit = (v) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};
const round = (v, places = 5) => v.map((x) => Number(x.toFixed(places)));

function along(keys, frame, read) {
  if (frame <= keys[0].frame) return read(keys[0]);
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return read(last);
  const i = keys.findLastIndex((k) => k.frame <= frame);
  const t = (frame - keys[i].frame) / (keys[i + 1].frame - keys[i].frame);
  return mix(read(keys[i]), read(keys[i + 1]), t);
}

/** The way the camera looks on a frame: toward the point its keys look at, or along its heading and tilt, each read off the straight line between two keys. */
const aimAt = (keys, frame) => {
  const place = along(keys, frame, (k) => k.at);
  if (keys[0].look_at) return unit(along(keys, frame, (k) => k.look_at).map((v, i) => v - place[i]));
  const [heading, tilt] = along(keys, frame, (k) => [k.heading, k.tilt ?? 0]);
  const h = (heading * Math.PI) / 180;
  const t = (tilt * Math.PI) / 180;
  return [Math.sin(h) * Math.cos(t), -Math.cos(h) * Math.cos(t), -Math.sin(t)];
};

/** Degrees between the way a card faces and the line from its middle to the camera (the card stands on the middle of its bottom edge). */
const angleTo = (cameraAt, person) => {
  const h = ((person.heading ?? 0) * Math.PI) / 180;
  const normal = [Math.sin(h), -Math.cos(h), 0];
  const centre = [person.at[0], person.at[1], person.at[2] + person.height / 2];
  const toward = unit(cameraAt.map((v, i) => v - centre[i]));
  return (Math.acos(Math.max(-1, Math.min(1, toward[0] * normal[0] + toward[1] * normal[1] + toward[2] * normal[2]))) * 180) / Math.PI;
};

/** What the worker says of the two files it decoded for each take card, as `complete` carries it. */
export const guideTakes = (spec = guideSpec()) =>
  (spec.people ?? [])
    .filter((p) => p.kind === "take_card")
    .map((p) => ({ name: p.name, take: { asset_id: p.take_asset_id, sha256: TAKE_SHA, verified: true }, matte: { asset_id: p.matte_asset_id, sha256: MATTE_SHA, verified: true }, frames: 400, fps: 24, width: 2160, height: 3840, matte_width: 1080, matte_height: 1920 }));

const ranges = (frames) => {
  const out = [];
  for (const f of frames) {
    const last = out[out.length - 1];
    if (last && f === last[1] + 1) last[1] = f;
    else out.push([f, f]);
  }
  return out;
};

/** How many drawn objects each name a guide leaves out stands for in these reports: the Meditate plan's cushion is two. */
export const LEFT_OUT_EACH = 2;

/**
 * What shot_guide.py's report says of the set when `spec` leaves objects out (set.leave_out): the names, how
 * many drawn objects that removed, and its sentence. Nothing when the guide leaves nothing out.
 */
export const guideLeftOut = (spec = guideSpec()) => {
  const names = Array.isArray(spec.set?.leave_out) ? spec.set.leave_out : [];
  const objects = names.length * LEFT_OUT_EACH;
  return names.length ? { names, objects, words: `Left out of this render, as the guide asks: ${names.join(", ")}. That is ${objects} drawn objects fewer than the plan lays out. The plan is not changed.` } : null;
};

/** The report shot_guide.py would write for `spec`, with `width` by `height` frames. */
export function guideReport(spec = guideSpec(), over = {}) {
  const frames = spec.frames;
  const leftOut = guideLeftOut(spec);
  const [width, height] = { "1080x1920": [1080, 1920], "1280x720": [1280, 720], "1920x1080": [1920, 1080] }[spec.size] ?? [720, 1280];
  const keys = spec.camera.keys;
  const numbers = Array.from({ length: frames }, (_, i) => i + 1);
  const at = numbers.map((n) => round(along(keys, n, (k) => k.at)));
  const aim = numbers.map((n) => round(aimAt(keys, n), 6));
  const focal = numbers.map((n) => Number(along(keys, n, (k) => [k.focal])[0].toFixed(4)));
  const people = (spec.people ?? []).map((person) => {
    const first = person.path ? person.path[0].at : person.at;
    const row = { name: person.name, kind: person.kind, at: first, heading: person.heading ?? 0, moves: !!person.path };
    if (person.kind === "stand_in") {
      const h = person.height ?? 1.7;
      Object.assign(row, { pose: person.pose ?? "standing", height: h, parts: 13, box: { min: [first[0] - 0.3, first[1] - 0.2, first[2]], max: [first[0] + 0.3, first[1] + 0.2, first[2] + h] }, limbs: "fixed: the figure does not animate" });
      if (person.path) row.track = numbers.map((n) => [...round(along(person.path, n, (k) => k.at), 4), person.heading ?? 0]);
      return row;
    }
    const take = numbers.map((n) => Math.min(person.start_frame + n - 1, person.start_frame + person.count - 1));
    const degrees = numbers.map((n) => Number(angleTo(at[n - 1], person).toFixed(3)));
    const px = numbers.map((n) => Number((80 + (n - 1) * 4).toFixed(2)));
    const wide = (person.height * 9) / 16;
    return Object.assign(row, {
      limit: "one flat view of the take: it reads only while the camera stays near the card's front",
      take: { start_frame: person.start_frame, count: person.count, frames: take, held_frames: ranges(numbers.filter((n) => n > person.count)), picture: { width: 2160, height: 3840 }, pattern: "f_%04d.png" },
      card: { width: wide, height: person.height, corners: [[first[0] + wide / 2, first[1], first[2]], [first[0] - wide / 2, first[1], first[2]], [first[0] - wide / 2, first[1], first[2] + person.height], [first[0] + wide / 2, first[1], first[2] + person.height]], faces: [0, 1, 0], centre: [first[0], first[1], first[2] + person.height / 2], lit: false, drawn: "emission under the Standard view, laid over the picture" },
      outline: { left: 0.2, right: 0.8, top: 0.1, bottom: 1, width_m: 0.405, height_m: 1.08 },
      angle: { degrees, warn_past: 20, warn_frames: ranges(numbers.filter((n) => degrees[n - 1] > 20)), behind_frames: [], most: Math.max(...degrees) },
      face: { px, from: "the head's outline in the take's matte (the neck), times 0.8", limit: 96, under_frames: ranges(numbers.filter((n) => px[n - 1] < 96)), under_count: px.filter((v) => v < 96).length, unmeasured_frames: [], least: Math.min(...px), most: Math.max(...px) },
    });
  });
  return {
    version: 1,
    guide_name: spec.name ?? "",
    plan_name: "Meditate terrace",
    rendered: true,
    frames,
    fps: 24,
    size: `${width}x${height}`,
    width,
    height,
    samples: 16,
    engine: "BLENDER_EEVEE",
    look: null,
    blender: "5.3.0",
    scene: { motion_blur: false, depth_of_field: false, fps: 24 },
    set: { planned: { objects: 40, instances: 344 }, objects: 344 - (leftOut ? leftOut.objects : 0), bounds: { min: [-9, -9, -1], max: [9, 9, 12] }, ground_level: -420, skipped: [], flat_materials: [], textures_left_out: ["flagstone"], drawn: "from the plan, every pbr material as its flat colour: a guide reads no texture file", ...(leftOut ? { left_out: leftOut } : {}) },
    camera: {
      interpolation: spec.camera.interpolation ?? "linear",
      sensor: 36,
      keys: keys.map((k) => ({ frame: k.frame, at: at[k.frame - 1], aim: aim[k.frame - 1], focal: focal[k.frame - 1], at_error: 0, aim_error: 0, focal_error: 0 })),
      worst_key_error: { at: 0, aim: 0, focal: 0 },
      at,
      aim,
      focal,
      shake: null,
    },
    people,
    ...(Array.isArray(spec.props) && spec.props.length
      ? {
          props: spec.props.map((prop) => {
            const first = prop.path ? prop.path[0] : prop;
            const row = { name: prop.name, kind: prop.kind, moves: !!prop.path, at: first.at, rotate: first.rotate ?? [0, 0, 0], drawn: "a plain solid in a flat colour: layout only", worst_at_error: 0 };
            if (prop.path) Object.assign(row, { interpolation: prop.interpolation ?? "linear", keys: prop.path.length, track: numbers.map((n) => round(along(prop.path, n, (k) => [...k.at, ...(k.rotate ?? [0, 0, 0])]), 4)) });
            return row;
          }),
        }
      : {}),
    void: { counted: "the set alone, the people out of the frame, as a set build counts it", pixels: width * height, frames: [], void_pixels: 0, worst: null },
    inside_frames: [],
    under_ground_frames: [],
    stills: [
      { label: "first", frame: 1, file: "still_first.png" },
      { label: "middle", frame: Math.floor((frames + 1) / 2), file: "still_middle.png" },
      { label: "last", frame: frames, file: "still_last.png" },
    ],
    clip: { dir: "frames", pattern: "f_%04d.png", start: 1, frames },
    warnings: ["him: the take has 10 frames and the guide 12: its last frame is held for 2 frames."],
    timings: { build: 4.2, render: 25.1, a_frame: 2.092, seconds: 29.6 },
    ...over,
  };
}
