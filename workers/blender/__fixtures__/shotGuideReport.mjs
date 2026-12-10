// A shot guide's spec and the report a render of it would write, for tests. Nothing here is rendered: the
// numbers are worked out from the spec the way shot_guide.py's report lays them out (straight lines between the
// camera's keys), so a test can change one of them and see it refused.
export const SET_ID = "00000000-0000-4000-8000-0000000000aa";
export const SHOT_ID = "00000000-0000-4000-8000-0000000000bb";

export const guideSpec = (over = {}) => ({
  version: 1,
  name: "B1 push in",
  set: { id: SET_ID, plan_revision: 3 },
  shot_id: SHOT_ID,
  frames: 12,
  camera: {
    keys: [
      { frame: 1, at: [0, 3.8, 0.5], look_at: [0, 0.38, 0.7], focal: 24 },
      { frame: 12, at: [-0.4, 2, 0.9], look_at: [0, 0.38, 0.9], focal: 40 },
    ],
  },
  people: [
    { name: "him", kind: "take_card", at: [0, 0.38, 0.11], heading: 180, height: 1.2, frames_dir: "meditate/B1/fg", start: 40, count: 10 },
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

const aimOf = (key) => {
  if (key.look_at) return unit(key.look_at.map((v, i) => v - key.at[i]));
  const h = (key.heading * Math.PI) / 180;
  const t = ((key.tilt ?? 0) * Math.PI) / 180;
  return [Math.sin(h) * Math.cos(t), -Math.cos(h) * Math.cos(t), -Math.sin(t)];
};

const ranges = (frames) => {
  const out = [];
  for (const f of frames) {
    const last = out[out.length - 1];
    if (last && f === last[1] + 1) last[1] = f;
    else out.push([f, f]);
  }
  return out;
};

/** The report shot_guide.py would write for `spec`, with `width` by `height` frames. */
export function guideReport(spec = guideSpec(), over = {}) {
  const frames = spec.frames;
  const [width, height] = spec.size === "1080x1920" ? [1080, 1920] : [720, 1280];
  const keys = spec.camera.keys;
  const numbers = Array.from({ length: frames }, (_, i) => i + 1);
  const at = numbers.map((n) => round(along(keys, n, (k) => k.at)));
  const aim = numbers.map((n) => round(unit(along(keys, n, aimOf)), 6));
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
    const take = numbers.map((n) => Math.min(person.start + n - 1, person.start + person.count - 1));
    const degrees = numbers.map((n) => Number((2 + (n - 1) * 2.5).toFixed(3)));
    const px = numbers.map((n) => Number((80 + (n - 1) * 4).toFixed(2)));
    const wide = (person.height * 9) / 16;
    return Object.assign(row, {
      limit: "one flat view of the take: it reads only while the camera stays near the card's front",
      take: { start: person.start, count: person.count, frames: take, held_frames: ranges(numbers.filter((n) => n > person.count)), picture: { width: 2160, height: 3840 }, pattern: "f_%04d.png" },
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
    set: { planned: { objects: 40, instances: 344 }, objects: 344, bounds: { min: [-9, -9, -1], max: [9, 9, 12] }, ground_level: -420, skipped: [], flat_materials: [], textures_left_out: ["flagstone"], drawn: "from the plan, every pbr material as its flat colour: a guide reads no texture file" },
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
