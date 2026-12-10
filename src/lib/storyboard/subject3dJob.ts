/**
 * A front-view relief built by the Studio worker (SQL `queue_subject_3d_build`, method "subject-3d-build").
 * It was named a "3D subject" until 10 Dec 2026 and the identifiers keep that name.
 *
 * A front-view relief is how far each height of the performer reaches forward and back, measured once from his own
 * takes, so a camera that moves near the front view sees depth in him and not a flat card. It is not a full 3D
 * model: it has nothing of his sides or back. The build is a job on the Studio; it leaves one `subjects_3d` row, a
 * report, and one report sheet (a picture).
 *
 * This file only turns those rows into the words the Setup page shows. No network.
 */

export type Subject3dRow = {
  id: string;
  name?: string | null;
  status?: string | null;
  front_asset_id?: string | null;
  view_asset_ids?: string[] | null;
  /** The `edit_renders` job that builds it. */
  build_render_id?: string | null;
  report?: unknown;
  report_asset_id?: string | null;
  error?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type Subject3dJob = {
  status?: string | null;
  progress?: number | null;
  error?: string | null;
};

export type Subject3dState = {
  phase: "queued" | "building" | "ready" | "failed";
  /** True while the page should keep asking: the build has not ended. */
  active: boolean;
  line: string;
};

/** A take's file name for an asset id, or null when the page does not know it. */
export type TakeNameOf = (assetId: string) => string | null | undefined;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** "IMG_6548.MOV" reads as "IMG_6548" in a sentence. */
export function takeLabel(name: string | null | undefined): string {
  const n = (name ?? "").trim();
  return n.replace(/\.[A-Za-z0-9]{2,4}$/, "") || "a take";
}

const labelOf = (assetId: unknown, nameOf: TakeNameOf): string => takeLabel(typeof assetId === "string" ? nameOf(assetId) : null);

/** A distance in metres, said in centimetres. The side of the card is said by the sentence around it. */
function cm(metres: number): string {
  const n = Math.round(Math.abs(metres) * 100);
  return n < 1 ? "under 1 cm" : `${n} cm`;
}

const percent = (fraction: number): number => Math.round(Math.abs(fraction) * 100);

/**
 * Which way a take sees him: the word the report gives, else read off how far round him the camera is. The bands
 * are the build's own (subject3d_build.py): under 50° a view does not show his depth, from 135° it is behind him.
 */
function angleWords(view: Record<string, unknown>): string | null {
  const role = text(view.role);
  if (role === "front") return "the front take";
  if (role && role !== "view") return `${role.replace(/[_-]+/g, " ")} view`;
  const yaw = num(view.yawDeg);
  if (yaw === null) return null;
  const off = Math.abs(yaw) % 360;
  const a = off > 180 ? 360 - off : off;
  const words = a < 20 ? "nearly the front view" : a < 50 ? "three-quarter view" : a < 135 ? "side view" : "view from behind";
  // his face does not read from his side, so the angle comes from his outline: the view that shows his torso
  // narrowest is taken as square-on to his side, and the others are measured against it
  if (view.yawFrom === "assumed") return a === 90 ? "the view square-on to his side" : `${words}, angle assumed`;
  return view.yawFrom === "outline" ? `${words} (about ${Math.round(a)}° round, read off his outline)` : words;
}

/** A count of moments ("22"), or the older yes/no. Null when the report does not say. */
function readableWords(value: unknown, samples: number | null, what: string, where: string): string | null {
  if (value === false || value === 0) return `${what} cannot be read ${where}`;
  const n = num(value);
  if (n !== null && samples !== null && n < samples) return `${what} reads in ${n} of ${samples} moments`;
  return null;
}

/** Where on him a height is, from the top of his head (0) to the lowest point of him (1), seated. */
function bodyWords(height: number): string {
  if (height < 0.2) return "at his head";
  if (height < 0.5) return "at his chest";
  if (height < 0.85) return "at his lap";
  return "at his shins";
}

function momentsWords(view: Record<string, unknown>): string | null {
  const found = num(view.found);
  const samples = num(view.samples);
  if (found !== null && samples !== null) return `${found} of ${samples} moments`;
  if (samples !== null) return `${samples} moments`;
  return null;
}

/**
 * The report as short sentences, in the order a person would ask: where the depth came from, how deep he is, where
 * a moving camera will show a stretch, where the takes disagree, what is missing. Only what the report holds is
 * said; a missing or misshapen field is skipped, never a crash.
 */
export function subject3dReportLines(report: unknown, nameOf: TakeNameOf = () => null): string[] {
  const r = rec(report);
  if (!r) return [];
  const lines: string[] = [];
  const views = list(r.views).map(rec).filter((v): v is Record<string, unknown> => !!v);
  const fromId = text(r.profileFrom);
  const source = views.find((v) => fromId !== null && v.assetId === fromId) ?? null;

  if (fromId !== null || source) {
    const inside = source ? [angleWords(source), momentsWords(source)].filter(Boolean).join(", ") : "";
    lines.push(`Depth read from ${labelOf(fromId ?? source?.assetId, nameOf)}${inside ? ` (${inside})` : ""}`);
  }
  for (const v of views) {
    if (v === source) continue;
    const said: string[] = [];
    const angle = angleWords(v);
    if (angle) said.push(angle);
    const moments = momentsWords(v);
    if (moments) said.push(`he was found in ${moments}`);
    if (v.usedForProfile === true) said.push("also used for his depth");
    if (v.cutByFrame === true) said.push("he runs off the edge of the frame");
    const face = readableWords(v.faceReadable, num(v.samples), "his face", "from here");
    if (face) said.push(face);
    if (said.length) lines.push(`${labelOf(v.assetId, nameOf)}: ${said.join(", ")}`);
  }

  const depth = rec(r.depth);
  if (depth) {
    // every figure is a distance behind his shins, the nearest part of him (the report's zero)
    const parts = [
      ["face", num(depth.faceM)],
      ["chest", num(depth.chestM)],
      ["lap", num(depth.lapM)],
      ["back", num(depth.backM)],
    ].filter((p): p is [string, number] => p[1] !== null);
    if (parts.length) {
      const said = parts.map(([what, m], i) => `${what} ${Math.round(Math.abs(m) * 100) < 1 ? "" : "about "}${cm(m)}${i === 0 ? " behind his shins" : ""}`).join(", ");
      lines.push(said.charAt(0).toUpperCase() + said.slice(1));
    }
  }

  const seam = rec(r.seam);
  if (seam) {
    const step = num(seam.steepestStepM);
    const stretch = num(seam.stretchAt15deg);
    const at = text(seam.atHeight);
    const atNumber = num(seam.atHeight);
    const where = at ? ` at his ${at.replace(/[_-]+/g, " ")}` : atNumber !== null ? ` ${bodyWords(atNumber)}` : "";
    const stretchWords = stretch !== null ? `about ${stretch.toFixed(1)}× stretch at 15° off axis` : null;
    if (step !== null) lines.push(`Steepest step ${cm(step)}${where}${stretchWords ? `: ${stretchWords}` : ""}`);
    else if (stretchWords) lines.push(`${stretchWords.charAt(0).toUpperCase()}${stretchWords.slice(1)}${where}`);
  }

  for (const p of list(r.poseMismatch).map(rec)) {
    if (!p) continue;
    // the build stores how far apart the hands are, not which way: the sentence does not claim higher or lower
    const median = num(p.handsHeightMedianDiff);
    if (median === null) continue;
    const max = num(p.handsHeightMaxDiff);
    const most = max !== null && percent(max) > percent(median) ? `, up to ${percent(max)}% at one moment` : "";
    const who = labelOf(p.assetId, nameOf);
    if (percent(median) === 0) lines.push(`${who}: hands sit where they do in the front take${most}`);
    else lines.push(`${who}: hands sit ${percent(median)}% of his height away from where they are in the front take${most} (pose differs)`);
  }

  for (const m of list(r.mouth).map(rec)) {
    if (!m) continue;
    const who = labelOf(m.assetId, nameOf);
    // 1 is his mouth opening and closing exactly when the front take's does; 0 is no link at all
    const agreement = num(m.agreement);
    if (m.readable === false || m.readable === 0) lines.push(`${who}: his mouth cannot be read from this angle`);
    else if (agreement === null) {
      if (m.readable === true || (num(m.readable) ?? 0) > 0) lines.push(`${who}: his mouth can be read, but not in enough moments to compare with the front take`);
    } else if (agreement >= 0.6) lines.push(`${who}: his mouth moves in step with the front take (${agreement.toFixed(2)} of 1)`);
    else if (agreement >= 0.3) lines.push(`${who}: his mouth moves only partly in step with the front take (${agreement.toFixed(2)} of 1)`);
    else lines.push(`${who}: his mouth does not move in step with the front take (${agreement.toFixed(2)} of 1). Check where this take sits on the song`);
  }

  const back = rec(r.back);
  if (back) {
    // the build's own sentence when it wrote one; the same thing in the page's words when it did not
    const note = text(back.note);
    if (note) lines.push(note);
    else if (back.seatedBackView === false) lines.push("No view from behind him was given. The relief shows his front take alone, so a camera cannot go behind him");
    else if (back.seatedBackView === true) lines.push("A take shows his back. It is used to measure his depth only: the relief shows his front take alone, so a camera cannot go behind him");
  }

  for (const n of list(r.notes)) {
    const note = text(n);
    if (note) lines.push(note);
  }
  return lines;
}

/** The job's own words for a failure, without the worker's "Failed." in front (the page says that itself). */
function reasonOf(...candidates: (string | null | undefined)[]): string {
  for (const c of candidates) {
    const t = (c ?? "").trim().replace(/^Failed\.?\s*/i, "");
    if (t) return t;
  }
  return "The Studio did not say why. Build it again.";
}

/**
 * One subject, in plain words. The subject row is what counts; the job row adds the percent while it builds and
 * the reason when it stops. `nameOf` turns a take's asset id into its file name for the summary.
 */
export function subject3dState(subject: Subject3dRow | null | undefined, job: Subject3dJob | null | undefined, nameOf: TakeNameOf = () => null): Subject3dState {
  if (!subject) return { phase: "queued", active: true, line: "Waiting for the Studio worker…" };
  if (subject.status === "ready") {
    const summary = subject3dReportLines(subject.report, nameOf)[0];
    return { phase: "ready", active: false, line: summary ? `Ready. ${summary}.` : "Ready." };
  }
  if (subject.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(subject.error, job?.error)}` };
  // the job can stop before its subject row hears of it: say so, and stop asking
  if (job?.status === "failed") return { phase: "failed", active: false, line: `Failed. ${reasonOf(job.error, subject.error)}` };
  if (job?.status === "cancelled") return { phase: "failed", active: false, line: "Failed. The build was cancelled. Build it again." };
  if (job?.status === "complete") return { phase: "building", active: true, line: "The Studio has finished measuring; saving the result…" };
  if (subject.status === "building" || job?.status === "rendering") {
    const p = num(job?.progress);
    return { phase: "building", active: true, line: `The Studio is measuring him${p !== null && p > 0 ? ` (${Math.round(Math.min(1, p) * 100)}%)` : ""}…` };
  }
  return { phase: "queued", active: true, line: "Waiting for the Studio worker…" };
}

/** True while any subject in the list is still being built. */
export function anySubject3dActive(subjects: readonly Subject3dRow[], jobOf: (subject: Subject3dRow) => Subject3dJob | null | undefined): boolean {
  return subjects.some((s) => subject3dState(s, jobOf(s)).active);
}
