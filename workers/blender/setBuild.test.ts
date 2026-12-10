import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { SET_BUILD_SIZES, setBuildCommand, setBuildScriptPath } from "./allowlist.mjs";
import { ORBIT_FPS, SET_BUILD_CAN, SET_BUILD_METHOD, SET_TEXTURES_CAN, TEXTURE_MAX_BYTES, buildReason, fetchTexture, readSetReport, runSetBuild, setBuildInputs } from "./setBuild.mjs";
import { WORKER_CAN, pollOnce, silentReviewArgv } from "./worker.mjs";
import * as edge from "../../supabase/functions/_shared/builtSet.ts";

const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const HOST = "p.supabase.co";
const up = (name: string) => `https://${HOST}/storage/v1/object/upload/sign/project-exports/u/p/sets/s1/j1/${name}?token=y`;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const plan = JSON.parse(readFileSync("workers/blender/__fixtures__/meditate_terrace_plan.json", "utf8")) as { views: { name: string }[]; orbits: { name: string; frames: number }[] };
const VIEWS = plan.views.map((v) => v.name);

const claimOf = (over: Record<string, unknown> = {}, uploads: Record<string, unknown> = {}) => ({
  render: { id: "j1", settings: { method_id: SET_BUILD_METHOD } },
  set: { id: "s1", name: "Meditate terrace", plan, planRevision: 3, preview: true, ...over },
  uploads: {
    blend: { path: "u/p/sets/s1/j1/set.blend", signedUrl: up("set.blend"), token: "y" },
    report: { path: "u/p/sets/s1/j1/report.json", signedUrl: up("report.json"), token: "y" },
    views: VIEWS.map((name) => ({ name, path: `u/p/sets/s1/j1/view_${name}.png`, signedUrl: up(`view_${name}.png`), token: "y" })),
    orbits: [{ name: "seat", path: "u/p/sets/s1/j1/orbit_seat.mp4", signedUrl: up("orbit_seat.mp4"), token: "y" }],
    ...uploads,
  },
});

const report = () => ({
  version: 1,
  rendered: true,
  scene: { objects: 344 },
  skipped: [],
  flat_materials: [],
  views: VIEWS.map((name) => ({ name, file: `view_${name}.png`, width: 540, height: 960, pixels: 518400, object: 400000, sky: 118400, void: 0, inside: "" })),
  orbits: [{ name: "seat", dir: "orbit_seat", frames: 96, width: 540, height: 960, pixels: 518400, void_pixels: 0, void_frames: [], inside_frames: [] }],
});

type Seen = { argv?: string[]; env?: Record<string, string>; plan?: unknown; killed?: boolean };
type Script = { code?: number; stderr?: string; hang?: boolean; report?: unknown; blend?: boolean; stills?: Buffer | null; frames?: number; result?: string | null; outside?: boolean };

/** Blender, faked: it reads --plan, writes what it is told to into --out, prints, and exits. Nothing is rendered. */
function blender(script: Script = {}, seen: Seen = {}) {
  return (bin: string, args: string[], opts: { env: Record<string, string> }) => {
    seen.argv = [bin, ...args];
    seen.env = opts.env;
    const out = args[args.indexOf("--out") + 1];
    seen.plan = JSON.parse(readFileSync(args[args.indexOf("--plan") + 1], "utf8"));
    if (script.blend !== false) writeFileSync(join(out, "set.blend"), "BLENDER-v503 not a real scene");
    if (script.report !== null) writeFileSync(join(out, "report.json"), typeof script.report === "string" ? script.report : JSON.stringify(script.report ?? report()));
    if (script.stills !== null) for (const name of VIEWS) writeFileSync(join(out, `view_${name}.png`), script.stills ?? PNG);
    if (script.outside) {
      const away = mkdtempSync(join(tmpdir(), "avt-set-away-"));
      writeFileSync(join(away, "x.blend"), "elsewhere");
      symlinkSync(join(away, "x.blend"), join(out, "set.blend.link"));
    }
    mkdirSync(join(out, "orbit_seat"), { recursive: true });
    for (let i = 1; i <= (script.frames ?? 96); i++) writeFileSync(join(out, "orbit_seat", `f_${String(i).padStart(4, "0")}.png`), PNG);
    const last = script.result === undefined ? JSON.stringify({ ok: true, blend: "set.blend", report: "report.json" }) : script.result;
    const printed = ["Blender 5.3.0\n", "PROGRESS 0.25 building 343 objects\n", "PROGRESS 0.6 orbit seat frame 40 of 96\n", ...(last ? [`${last}\n`] : []), "Blender quit\n"];
    return {
      stdout: { on: (ev: string, cb: (c: string) => void) => ev === "data" && printed.forEach((chunk) => cb(chunk)) },
      stderr: { on: (ev: string, cb: (c: string) => void) => ev === "data" && script.stderr && cb(script.stderr) },
      on: (ev: string, cb: (code?: number) => void) => {
        if (ev === "close" && !script.hang) cb(script.code ?? 0);
      },
      kill: () => {
        seen.killed = true;
      },
    };
  };
}

function setup() {
  const workDir = mkdtempSync(join(tmpdir(), "avt-set-build-"));
  const said: { event: string; detail?: string; progress?: number }[] = [];
  const say = vi.fn(async (event: string, extra: { detail?: string; progress?: number } = {}) => {
    said.push({ event, ...extra });
  });
  const sent: { url: string; file: string; type: string }[] = [];
  const uploadFile = vi.fn(async (url: string, file: string, type: string) => {
    sent.push({ url, file, type });
    const data = readFileSync(file);
    return { sha256: sha(data), bytes: data.length, durationSeconds: null };
  });
  const encodes: string[][] = [];
  const runCommand = vi.fn(async (argv: string[]) => {
    encodes.push(argv);
    writeFileSync(argv[argv.length - 1], "not a real clip");
    return { stdout: "", stderr: "" };
  });
  const base = { workDir, say, uploadFile, runCommand, reviewArgv: silentReviewArgv, storageHost: HOST, blender: "/Applications/Blender 5.3.app/Contents/MacOS/Blender", ffmpeg: "/opt/homebrew/bin/ffmpeg", progressEveryMs: 0 };
  return { workDir, said, sent, encodes, uploadFile, runCommand, base };
}

describe("what a claim hands a set build", () => {
  it("is a plan that passes its check and a signed place for every file", () => {
    const ok = setBuildInputs(claimOf(), HOST);
    expect(ok).toMatchObject({ ok: true, preview: true, name: "Meditate terrace", counts: { objects: 108, instances: 343, views: 4, orbits: 1, orbitFrames: 96 } });
    expect(ok.uploads.views.map((v: { name: string }) => v.name)).toEqual(VIEWS);
    expect(ok.uploads.orbits).toEqual([{ name: "seat", signedUrl: up("orbit_seat.mp4"), frames: 96 }]);
    // anything but an outright false is the small size
    expect(setBuildInputs(claimOf({ preview: false }), HOST)).toMatchObject({ preview: false });
    expect(setBuildInputs(claimOf({ preview: "no" }), HOST)).toMatchObject({ preview: true });
    expect(setBuildInputs({ render: { id: "j1" } }, HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/handed no plan/) });
    expect(setBuildInputs(claimOf({ plan: { ...plan, version: 2 } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/^the plan does not pass its check: version .*Change the plan on Setup, save it and build again\.$/) });
    // an upload link has to be https, on this project's Storage, for every file and in the plan's order
    expect(setBuildInputs(claimOf({}, { blend: { signedUrl: "http://p.supabase.co/x" } }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/scene file and the report/) });
    expect(setBuildInputs(claimOf({}, { report: { signedUrl: "https://elsewhere.example/x" } }), HOST)).toMatchObject({ ok: false });
    expect(setBuildInputs(claimOf({}, { views: claimOf().uploads.views.slice(1) }), HOST)).toMatchObject({ ok: false, error: expect.stringMatching(/every view's still and every orbit's clip/) });
    expect(setBuildInputs(claimOf({}, { views: [...claimOf().uploads.views].reverse() }), HOST)).toMatchObject({ ok: false });
    expect(setBuildInputs(claimOf({}, { orbits: [] }), HOST)).toMatchObject({ ok: false });
  });
});

describe("the set build command", () => {
  it("is Blender on the repo's own script, with two paths the worker made and one of two fixed sizes", () => {
    expect(SET_BUILD_SIZES).toEqual({ preview: { pct: 50, samples: 16 }, full: { pct: 100, samples: 32 } });
    expect(setBuildScriptPath()).toMatch(/workers\/blender\/set_build\.py$/);
    expect(existsSync(setBuildScriptPath())).toBe(true);
    expect(setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json", outDir: "/w" })).toEqual([
      "/b/Blender", "--python-exit-code", "1", "-b", "--factory-startup", "-P", setBuildScriptPath(), "--", "--plan", "/w/plan.json", "--out", "/w", "--pct", "50", "--samples", "16",
    ]);
    expect(setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json", outDir: "/w", preview: false }).slice(-4)).toEqual(["--pct", "100", "--samples", "32"]);
    // no device, no engine and no audio is named; nothing but the two paths varies
    const argv = setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json", outDir: "/w" }).join(" ");
    expect(argv).not.toMatch(/METAL|CYCLES|--engine|--device|-a\b|\.mp3|\.wav/i);
    expect(() => setBuildCommand({ blender: "Blender", planFile: "/w/plan.json", outDir: "/w" })).toThrow(/absolute blender path/);
    expect(() => setBuildCommand({ blender: "/b/Blender", planFile: "plan.json", outDir: "/w" })).toThrow(/absolute planFile path/);
    expect(() => setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json" })).toThrow(/absolute outDir path/);
    // the record of texture files is a third path the worker made, named only when the plan has textures
    expect(setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json", outDir: "/w", texturesFile: "/w/textures.json" })).toEqual([
      "/b/Blender", "--python-exit-code", "1", "-b", "--factory-startup", "-P", setBuildScriptPath(), "--", "--plan", "/w/plan.json", "--out", "/w", "--textures", "/w/textures.json", "--pct", "50", "--samples", "16",
    ]);
    expect(() => setBuildCommand({ blender: "/b/Blender", planFile: "/w/plan.json", outDir: "/w", texturesFile: "textures.json" })).toThrow(/absolute texturesFile path/);
  });

  it("keeps the script's own sentence over Blender's last line", () => {
    expect(buildReason("Traceback\nThe set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again.\nBlender quit\n")).toBe(
      "The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again.",
    );
    expect(buildReason("something broke\nError: Python: Traceback\n")).toBe("Error: Python: Traceback");
    expect(buildReason("")).toBe("");
  });
});

describe("a set build on the worker", () => {
  it("writes the plan, runs Blender once, makes the orbit clip and uploads every file", async () => {
    const { workDir, said, sent, encodes, base } = setup();
    const seen: Seen = {};
    const body = await runSetBuild(claimOf(), { ...base, spawnImpl: blender({}, seen) as never, env: { PATH: "/usr/bin", AVT_WORKER_SECRET: "hush" } });

    const real = seen.argv?.[seen.argv.indexOf("--out") + 1] as string;
    expect(seen.argv).toEqual(setBuildCommand({ blender: base.blender, planFile: join(real, "plan.json"), outDir: real, preview: true }));
    expect(seen.plan).toEqual(plan);
    // the script runs without the worker's secret and with a temp folder of its own
    expect(seen.env?.AVT_WORKER_SECRET).toBeUndefined();
    expect(seen.env?.TMPDIR).toBe(join(real, "tmp"));

    // one silent clip per orbit, from the frames, at the review rate
    expect(encodes).toHaveLength(1);
    expect(encodes[0]).toEqual(silentReviewArgv(base.ffmpeg, { kind: "png", dir: join(real, "orbit_seat"), pattern: "f_%04d.png", start: 1 }, join(real, "orbit_seat.mp4"), { fps: ORBIT_FPS }));
    expect(encodes[0]).toContain("-an");

    expect(sent.map((s) => [new URL(s.url).pathname.split("/").pop(), s.type])).toEqual([
      ["set.blend", "application/octet-stream"],
      ["report.json", "application/json"],
      ...VIEWS.map((name) => [`view_${name}.png`, "image/png"]),
      ["orbit_seat.mp4", "video/mp4"],
    ]);
    expect(body.set.report).toEqual(report());
    expect(body.set.files.blend).toEqual({ sha256: sha("BLENDER-v503 not a real scene"), bytes: 29 });
    expect(body.set.files.views.map((v: { name: string }) => v.name)).toEqual(VIEWS);
    expect(body.set.files.orbits).toEqual([{ name: "seat", sha256: sha("not a real clip"), bytes: 15 }]);
    // what the worker sends is what AVT's check takes: complete, with no void
    const accepted = edge.acceptSetBuild(body.set, plan as never);
    expect(accepted).toMatchObject({ ok: true, value: { complete: true, voidPixels: 0, frames: 100 } });

    expect(said[0]).toMatchObject({ event: "progress", detail: "building Meditate terrace: 343 objects, 4 views, 96 orbit frames, preview size" });
    expect(said.map((s) => s.detail)).toContain("orbit seat frame 40 of 96");
    const progress = said.map((s) => s.progress ?? 0);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
    expect(Math.max(...progress)).toBeLessThan(1);
    expect(existsSync(workDir)).toBe(true);
  });

  it("renders at full size only when the claim says the build is not a preview", async () => {
    const { base } = setup();
    const seen: Seen = {};
    await runSetBuild(claimOf({ preview: false }), { ...base, spawnImpl: blender({}, seen) as never });
    expect(seen.argv?.slice(-4)).toEqual(["--pct", "100", "--samples", "32"]);
  });

  it("stops before Blender when the plan does not pass, or the worker cannot finish the job", async () => {
    const { base } = setup();
    const spawnImpl = vi.fn();
    await expect(runSetBuild(claimOf({ plan: { ...plan, objects: "none" } }), { ...base, spawnImpl: spawnImpl as never })).rejects.toThrow(/the plan does not pass its check: objects/);
    await expect(runSetBuild(claimOf(), { ...base, uploadFile: null, spawnImpl: spawnImpl as never })).rejects.toThrow(/no upload step/);
    await expect(runSetBuild(claimOf(), { ...base, reviewArgv: null, spawnImpl: spawnImpl as never })).rejects.toThrow(/no step that makes an orbit's clip/);
    await expect(runSetBuild(claimOf(), { ...base, blender: "", spawnImpl: spawnImpl as never })).rejects.toThrow(/does not know where Blender is/);
    await expect(runSetBuild(claimOf(), { ...base, workDir: "", spawnImpl: spawnImpl as never })).rejects.toThrow(/no folder to work in/);
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it("fails with the script's own sentence, and uploads nothing", async () => {
    const { base, uploadFile } = setup();
    const stderr = "The set was not built: the plan makes 7000 objects and 6000 is the most. Change the plan on Setup, save it and build again.\nBlender quit\n";
    await expect(runSetBuild(claimOf(), { ...base, spawnImpl: blender({ code: 1, stderr, result: null }) as never })).rejects.toThrow(/^The set was not built: the plan makes 7000 objects/);
    await expect(runSetBuild(claimOf(), { ...base, spawnImpl: blender({ code: 1, result: null }) as never })).rejects.toThrow(/stopped \(exit 1\) and gave no reason/);
    // exit 0 with no result line is not a build
    await expect(runSetBuild(claimOf(), { ...base, spawnImpl: blender({ result: null }) as never })).rejects.toThrow(/gave no reason/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("refuses a build that did not write every file it should have", async () => {
    const uploadFile = vi.fn();
    // each job has a folder of its own: a file from an earlier build is never there
    const run = (script: Script) => runSetBuild(claimOf(), { ...setup().base, uploadFile: uploadFile as never, spawnImpl: blender(script) as never });
    await expect(run({ blend: false })).rejects.toThrow(/wrote no scene file/);
    await expect(run({ report: null })).rejects.toThrow(/wrote no report/);
    await expect(run({ report: "{not json" })).rejects.toThrow(/could not be read/);
    await expect(run({ report: { ...report(), rendered: false } })).rejects.toThrow(/no rendered frames/);
    await expect(run({ stills: null })).rejects.toThrow(/wrote no still for view 6547/);
    await expect(run({ stills: Buffer.from("GIF89a not a png") })).rejects.toThrow(/still for view 6547 is not a PNG picture/);
    await expect(run({ frames: 95 })).rejects.toThrow(/wrote 95 of orbit seat's 96 frames/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("says which step failed when the clip or an upload does not go through", async () => {
    const one = setup();
    const noClip = vi.fn(async () => {
      throw new Error("ffmpeg: not found");
    });
    await expect(runSetBuild(claimOf(), { ...one.base, runCommand: noClip as never, spawnImpl: blender() as never })).rejects.toThrow(/the clip of orbit seat could not be made \(ffmpeg: not found\).*AVT_FFMPEG/);
    expect(one.uploadFile).not.toHaveBeenCalled();
    const two = setup();
    const silent = vi.fn(async () => ({ stdout: "", stderr: "" }));
    await expect(runSetBuild(claimOf(), { ...two.base, runCommand: silent as never, spawnImpl: blender() as never })).rejects.toThrow(/clip of orbit seat was not written/);
    const three = setup();
    const refused = vi.fn(async () => {
      throw new Error("upload failed 403");
    });
    await expect(runSetBuild(claimOf(), { ...three.base, uploadFile: refused as never, spawnImpl: blender() as never })).rejects.toThrow(/the scene file could not be sent to AVT \(upload failed 403\)/);
  });

  it("stops a build that hangs", async () => {
    const { base } = setup();
    const seen: Seen = {};
    await expect(runSetBuild(claimOf(), { ...base, buildTimeoutMs: 20, spawnImpl: blender({ hang: true }, seen) as never })).rejects.toThrow(/did not finish in 0 minutes and was stopped/);
    expect(seen.killed).toBe(true);
  });

  it("reads a report only when it is a set's report", () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-set-report-"));
    const file = join(dir, "report.json");
    writeFileSync(file, JSON.stringify(report()));
    expect(readSetReport(file)).toEqual(report());
    expect(() => readSetReport(file, { stat: (() => ({ size: 5 * 1024 * 1024 })) as never })).toThrow(/far larger/);
    writeFileSync(file, "[]");
    expect(() => readSetReport(file)).toThrow(/no rendered frames/);
  });
});

describe("a set build's texture files on the worker", () => {
  const U = "3ca10935-8c3d-4479-9a0c-8bfe8050840c";
  const P = "295ebf3f-3d92-449c-be13-e2b0f8b3fbc3";
  const at = (name: string) => `${U}/${P}/textures/${name}`;
  const link = (path: string) => `https://${HOST}/storage/v1/object/sign/project-references/${path}?token=SECRET-TOKEN`;
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a picture of paving")]);
  const PNG_FILE = Buffer.concat([PNG, Buffer.from("a picture of a normal map")]);
  const textured = { ...plan, materials: { ...(plan as unknown as { materials: Record<string, unknown> }).materials, paving: { kind: "pbr", base_colour: at("paving_diff.jpg"), normal: at("paving_nor_gl.png"), scale: 2 } } };
  const signed = [at("paving_diff.jpg"), at("paving_nor_gl.png")].map((path) => ({ path, signedUrl: link(path) }));
  const texturedClaim = (textures: unknown = signed) => ({ ...claimOf({ plan: textured }), textures });
  const storage = (files: Record<string, Buffer | number>) =>
    vi.fn(async (url: string) => {
      const path = decodeURIComponent(new URL(url).pathname.split("/project-references/")[1]);
      const file = files[path];
      return typeof file === "number" || file === undefined ? new Response("no", { status: typeof file === "number" ? file : 404 }) : new Response(file);
    });

  it("needs a signed link on this project's Storage for every file the plan names", () => {
    expect(setBuildInputs(texturedClaim(), HOST)).toMatchObject({ ok: true, textures: signed });
    expect(setBuildInputs(claimOf(), HOST)).toMatchObject({ ok: true, textures: [] });
    const missing = `the claim did not sign texture file ${at("paving_nor_gl.png")} for this build. Check the file is in the project's folder in AVT, then build again from Setup.`;
    expect(setBuildInputs(texturedClaim([signed[0]]), HOST)).toEqual({ ok: false, error: missing });
    expect(setBuildInputs({ ...claimOf({ plan: textured }) }, HOST)).toMatchObject({ ok: false });
    // a link that is not a signed read on this project's Storage is not a link
    for (const bad of [`https://elsewhere.example/storage/v1/object/sign/project-references/${at("paving_nor_gl.png")}?token=t`, `http://${HOST}/storage/v1/object/sign/x`, `https://${HOST}/functions/v1/x`, "", null]) {
      expect(setBuildInputs(texturedClaim([signed[0], { path: at("paving_nor_gl.png"), signedUrl: bad }]), HOST), String(bad)).toEqual({ ok: false, error: missing });
    }
    // a file the claim signed and the plan does not name is not fetched
    expect(setBuildInputs(texturedClaim([...signed, { path: at("extra.jpg"), signedUrl: link(at("extra.jpg")) }]), HOST)).toMatchObject({ ok: true, textures: signed });
  });

  it("downloads each into the job's own folder and hands Blender the record of where", async () => {
    const { workDir, said, base } = setup();
    const seen: Seen & { textures?: Record<string, string>; held?: Record<string, Buffer> } = {};
    const fake = blender({ report: { ...report(), textured_materials: [{ name: "paving" }] } }, seen);
    const spawnImpl = (bin: string, args: string[], opts: { env: Record<string, string> }) => {
      seen.textures = JSON.parse(readFileSync(args[args.indexOf("--textures") + 1], "utf8"));
      seen.held = Object.fromEntries(Object.entries(seen.textures as Record<string, string>).map(([path, file]) => [path, readFileSync(file)]));
      return fake(bin, args, opts);
    };
    const fetchImpl = storage({ [at("paving_diff.jpg")]: JPG, [at("paving_nor_gl.png")]: PNG_FILE });
    const body = await runSetBuild(texturedClaim(), { ...base, fetchImpl: fetchImpl as never, spawnImpl: spawnImpl as never });

    const real = seen.argv?.[seen.argv.indexOf("--out") + 1] as string;
    expect(seen.argv).toEqual(setBuildCommand({ blender: base.blender, planFile: join(real, "plan.json"), outDir: real, preview: true, texturesFile: join(real, "textures.json") }));
    // named by the worker, by what the bytes are, inside this job's folder
    expect(seen.textures).toEqual({ [at("paving_diff.jpg")]: join(real, "textures", "tex_001.jpg"), [at("paving_nor_gl.png")]: join(real, "textures", "tex_002.png") });
    expect(seen.held?.[at("paving_diff.jpg")].equals(JPG)).toBe(true);
    expect(seen.held?.[at("paving_nor_gl.png")].equals(PNG_FILE)).toBe(true);
    expect(real.startsWith(workDir) || workDir.endsWith(real.split("/").pop() as string)).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    // no link, and no part of one, in anything the job says
    expect(JSON.stringify(said)).not.toMatch(/token|SECRET|object\/sign/);
    expect(said.map((s) => s.detail)).toContain("fetching 2 texture files");
    expect(said.map((s) => s.detail)).toContain("building Meditate terrace: 343 objects, 4 views, 96 orbit frames, 2 texture files, preview size");
    expect(edge.acceptSetBuild(body.set, textured as never)).toMatchObject({ ok: true, value: { complete: true } });
  });

  it("stops before Blender, naming the file and never its link, when one does not arrive or is not a picture", async () => {
    const { base } = setup();
    const spawnImpl = vi.fn();
    const run = (files: Record<string, Buffer | number>, fetchImpl: unknown = storage(files)) =>
      runSetBuild(texturedClaim(), { ...base, fetchImpl: fetchImpl as never, spawnImpl: spawnImpl as never }).then(
        () => "",
        (e: Error) => e.message,
      );
    const nor = at("paving_nor_gl.png");
    expect(await run({ [at("paving_diff.jpg")]: JPG })).toBe(`texture file ${nor} could not be downloaded (Storage answered 404). Check the file is in the project's folder in AVT, then build again from Setup.`);
    expect(await run({ [at("paving_diff.jpg")]: JPG, [nor]: 400 })).toMatch(/Storage answered 400/);
    expect(await run({ [at("paving_diff.jpg")]: JPG, [nor]: Buffer.from("<html>not a picture</html>") })).toBe(`texture file ${nor} is not a JPEG or a PNG picture. Put a JPEG or PNG at that path, then build again from Setup.`);
    expect(await run({ [at("paving_diff.jpg")]: JPG, [nor]: Buffer.alloc(0) })).toMatch(/is not a JPEG or a PNG picture/);
    const broken = vi.fn(async (url: string) => {
      throw new Error(`connect ECONNRESET ${url}`);
    });
    const said = await run({}, broken);
    expect(said).toBe(`texture file ${at("paving_diff.jpg")} could not be downloaded: the call to AVT's Storage did not go through. Build the set again from Setup.`);
    expect(said).not.toMatch(/token|SECRET|https:/);
    expect(spawnImpl).not.toHaveBeenCalled();
  });

  it("stops reading a file that is larger than a texture may be", async () => {
    const { workDir } = setup();
    const texture = { path: at("huge.png"), signedUrl: link(at("huge.png")) };
    const big = Buffer.concat([PNG, Buffer.alloc(5000)]);
    // the size Storage declares is enough to refuse it
    const declared = vi.fn(async () => new Response(big, { headers: { "content-length": String(big.length) } }));
    await expect(fetchTexture(texture, workDir, 1, { fetchImpl: declared as never, maxBytes: 1024 })).rejects.toThrow(`texture file ${at("huge.png")} is larger than 0 MB, the most a texture file may be. Use a smaller picture (4K is enough for a set).`);
    // and with no declared size, the count of what arrived is
    let pulled = 0;
    const stream = new ReadableStream({
      pull(controller) {
        pulled += 1;
        controller.enqueue(new Uint8Array(400));
        if (pulled > 50) controller.close();
      },
    });
    const undeclared = vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), body: stream }));
    await expect(fetchTexture(texture, workDir, 1, { fetchImpl: undeclared as never, maxBytes: 1024 })).rejects.toThrow(/is larger than 0 MB/);
    expect(pulled).toBeLessThan(10);
    expect(existsSync(join(workDir, "tex_001.png"))).toBe(false);
    expect(TEXTURE_MAX_BYTES).toBe(32 * 1024 * 1024);
    // a file inside the limit is written whole, with its hash
    const ok = await fetchTexture(texture, workDir, 7, { fetchImpl: (async () => new Response(big)) as never });
    expect(ok).toEqual({ file: join(workDir, "tex_007.png"), bytes: big.length, sha256: sha(big) });
  });
});

describe("the worker and AVT agree", () => {
  it("on the method, the capability word and the clip rate", () => {
    expect(SET_BUILD_METHOD).toBe(edge.SET_BUILD_METHOD);
    expect(SET_BUILD_CAN).toBe(edge.SET_BUILD_CAN);
    expect(SET_TEXTURES_CAN).toBe(edge.SET_TEXTURES_CAN);
    expect(WORKER_CAN).toContain(SET_TEXTURES_CAN);
    expect(TEXTURE_MAX_BYTES).toBe(edge.TEXTURE_MAX_BYTES);
    expect(ORBIT_FPS).toBe(edge.ORBIT_FPS);
    expect(WORKER_CAN).toContain(SET_BUILD_CAN);
  });
});

describe("the worker loop", () => {
  const apiOf = (calls: Record<string, unknown>[]) =>
    vi.fn(async (b: Record<string, unknown>) => {
      calls.push(b);
      if (b.action === "claim") return claimOf();
      if (b.action === "complete") return { ok: true, status: "incomplete", words: "Incomplete. Orbit seat shows void in 2 of its 96 frames: 40 to 41." };
      return { ok: true };
    });

  it("finishes a set build, uploads each file as what it is and clears its folder", async () => {
    const calls: Record<string, unknown>[] = [];
    const body = { set: { report: report(), files: {} } };
    let workDir = "";
    const setBuild = vi.fn(async (_claim: unknown, opts: { workDir: string; blender: string; uploadFile: (url: string, file: string, type: string) => Promise<unknown>; reviewArgv: unknown; runCommand: unknown }) => {
      workDir = opts.workDir;
      expect(existsSync(workDir)).toBe(true);
      expect(opts.blender).toBe("/b");
      expect(opts.reviewArgv).toBe(silentReviewArgv);
      expect(typeof opts.runCommand).toBe("function");
      await opts.uploadFile(up("view_6547.png"), "/w/view_6547.png", "image/png");
      return body;
    });
    const uploadFile = vi.fn(async () => ({ sha256: sha(PNG), bytes: PNG.length }));
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", setBuild: setBuild as never, uploadFile: uploadFile as never });
    expect(result).toEqual({ id: "j1", ok: true });
    expect(calls[0]).toMatchObject({ action: "claim", can: expect.arrayContaining([SET_BUILD_CAN]) });
    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(up("view_6547.png"), "/w/view_6547.png", undefined, undefined, "image/png");
    expect(calls.find((c) => c.action === "complete")).toMatchObject({ renderId: "j1", workerId: "w", set: body.set });
    // AVT's own words about the frames are the last line on the job
    const lines = calls.filter((c) => c.action === "progress").map((c) => String(c.line));
    expect(lines[lines.length - 1]).toBe("done built set Meditate terrace: Incomplete. Orbit seat shows void in 2 of its 96 frames: 40 to 41.");
    expect(calls.some((c) => c.action === "fail")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });

  it("fails the job with the reason, and still clears its folder", async () => {
    const calls: Record<string, unknown>[] = [];
    let workDir = "";
    const setBuild = vi.fn(async (_claim: unknown, opts: { workDir: string }) => {
      workDir = opts.workDir;
      throw new Error("The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again.");
    });
    const result = await pollOnce({ api: apiOf(calls) as never, workerId: "w", root: "/root", blender: "/b", setBuild: setBuild as never, uploadFile: vi.fn() as never });
    expect(result).toEqual({ id: "j1", ok: false });
    expect(calls.find((c) => c.action === "fail")).toMatchObject({ error: "Failed. The set was not built: objects[3].material names no material. Change the plan on Setup, save it and build again." });
    expect(calls.some((c) => c.action === "complete")).toBe(false);
    expect(existsSync(workDir)).toBe(false);
  });
});
