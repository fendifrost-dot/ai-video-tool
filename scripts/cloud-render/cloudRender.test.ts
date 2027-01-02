// @vitest-environment node
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { findCredential } from "./credentials.mjs";
import { fetchIpv4 } from "./netPrefer.mjs";
import { resetWakeState, wakeL4 } from "./wake-l4.mjs";
import { parseToolResult } from "./mcpClient.mjs";
import { headlessBlenderCommand, parseBlenderArgv, validateHeadlessJob } from "../../workers/blender/headlessArgv.mjs";
import * as edge from "../../supabase/functions/_shared/headlessRender.ts";

const ASSET = "bc775d27-0379-4a6c-9f98-1968127790d4";

describe("cloud render argv", () => {
  it("parses a headless blend render and refuses a GUI call", () => {
    const parsed = parseBlenderArgv(["blender", "-b", "scene.blend", "-o", "//out/frame_", "-F", "PNG", "-f", "1"], { exists: (p) => p === "scene.blend" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.files).toEqual([{ path: "scene.blend", name: "scene.blend", role: "blend" }]);
    expect(parsed.blender).toMatchObject({ frame: 1, format: "PNG", output_name: "frame_" });
    expect(parseBlenderArgv(["blender", "scene.blend"]).ok).toBe(false);
  });

  it("parses a Python script and rewrites a local input path", () => {
    const parsed = parseBlenderArgv(["-b", "-P", "guide.py", "--", "--out", "out", "--tex", "/tmp/tex.png"], {
      exists: (p) => p === "guide.py" || p === "/tmp/tex.png",
    });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.script_args).toEqual(["--out", "out", "--tex", "in/tex.png"]);
    const kept = parseBlenderArgv(["-b", "-P", "guide.py", "--", "--out", "out/cube"], { exists: (p) => p === "guide.py" });
    expect(kept.ok).toBe(true);
    if (kept.ok) expect(kept.script_args).toEqual(["--out", "out/cube"]);
  });

  it("builds worker argv from structured fields, never from a job-row command", () => {
    const argv = headlessBlenderCommand({
      blender: "/usr/bin/blender",
      scriptFile: "/job/in/tiny_cube.py",
      outDir: "/job/out",
      job: { blender: { format: "PNG", output_name: "cube" }, script_args: ["--out", "out/cube"] },
    });
    expect(argv.slice(0, 6)).toEqual(["/usr/bin/blender", "--python-exit-code", "1", "-b", "--factory-startup", "--disable-autoexec"]);
    expect(argv).toContain("-P");
    expect(argv).toContain("/job/in/tiny_cube.py");
    expect(() => headlessBlenderCommand({ blender: "blender", outDir: "/job/out", job: { blender: {}, script_args: [] } })).toThrow(/absolute/);
  });

  it("checks the structured request the same way on the worker and in AVT", () => {
    const raw = { files: [{ asset_id: ASSET, name: "scene.blend", role: "blend" }], blender: { frame: 1 }, script_args: ["--out", "out"] };
    expect(validateHeadlessJob(raw).ok).toBe(edge.normalizeHeadlessJob(raw).ok);
    expect(validateHeadlessJob({ ...raw, command: "x" }).ok).toBe(false);
  });
});

describe("credentials and MCP answers", () => {
  it("reads a secret from the env file and never needs an Anthropic key", () => {
    const home = mkdtempSync(join(tmpdir(), "avt-cred-"));
    const dir = join(home, ".config/avt");
    spawnSync("mkdir", ["-p", dir]);
    writeFileSync(join(dir, "cloud-render.env"), `AVT_BATCH_SECRET=${"a".repeat(64)}\n`);
    expect(findCredential({ env: {}, home })).toEqual({ secret: "a".repeat(64), source: join(dir, "cloud-render.env") });
    expect(findCredential({ env: { ANTHROPIC_API_KEY: "sk-ant" }, home: mkdtempSync(join(tmpdir(), "avt-empty-")) })).toBeNull();
  });

  it("takes the AVT MCP secret from Claude config and ignores an unrelated hash", () => {
    const home = mkdtempSync(join(tmpdir(), "avt-claude-"));
    writeFileSync(join(home, ".claude.json"), JSON.stringify({
      other: "b".repeat(64),
      mcpServers: { avt: { url: `https://example.supabase.co/functions/v1/avt-mcp/${"c".repeat(64)}` } },
    }));
    expect(findCredential({ env: {}, home })).toEqual({ secret: "c".repeat(64), source: join(home, ".claude.json") });
  });

  it("reads the AVT secret from a project mcpServers header and a repo .mcp.json env block", () => {
    const home = mkdtempSync(join(tmpdir(), "avt-claude-proj-"));
    writeFileSync(join(home, ".claude.json"), JSON.stringify({
      projects: {
        "/Users/workhard/Projects/ai-video-tool": {
          mcpServers: {
            avt: {
              url: "https://example.supabase.co/functions/v1/avt-mcp",
              headers: { "x-api-key": "d".repeat(64) },
            },
          },
        },
      },
    }));
    expect(findCredential({ env: {}, home })?.secret).toBe("d".repeat(64));

    const home2 = mkdtempSync(join(tmpdir(), "avt-mcpjson-"));
    const repo = join(home2, "Projects", "ai-video-tool");
    spawnSync("mkdir", ["-p", repo]);
    writeFileSync(join(repo, ".mcp.json"), JSON.stringify({
      mcpServers: {
        avt: {
          url: "https://example.supabase.co/functions/v1/avt-mcp",
          env: { AVT_BATCH_SECRET: "e".repeat(64) },
        },
      },
    }));
    expect(findCredential({ env: {}, home: home2 })).toEqual({ secret: "e".repeat(64), source: join(repo, ".mcp.json") });
  });

  it("holds the wake wall clock when a request hangs like IPv6", async () => {
    resetWakeState();
    let release;
    const hung = new Promise((resolve) => { release = resolve; });
    const started = Date.now();
    await expect(wakeL4({
      budgetMs: 200,
      say: () => {},
      request: () => hung,
    })).rejects.toMatchObject({ code: "L4_UNAVAILABLE" });
    expect(Date.now() - started).toBeLessThan(1500);
    release({ ok: false });
  });

  it("retries a failed fetch and prefers the IPv4 helper", async () => {
    let calls = 0;
    const res = await fetchIpv4("https://example.invalid", {}, {
      retries: 2,
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) throw new Error("fetch failed");
        return new Response("ok");
      },
    });
    expect(calls).toBe(2);
    expect(await res.text()).toBe("ok");
  });

  it("parses the cloud CLI and prints help", () => {
    const cli = join(process.cwd(), "scripts/cloud-render/avt-cloud-render.mjs");
    const checked = spawnSync("node", ["--check", cli], { encoding: "utf8" });
    expect(checked.status).toBe(0);
    const help = spawnSync("node", [cli, "--help"], { encoding: "utf8" });
    expect(help.status).toBe(0);
    expect(help.stdout).toMatch(/avt-cloud-render --test/);
  });

  it("reads a tool error in words", () => {
    expect(parseToolResult({ result: { content: [{ type: "text", text: JSON.stringify({ job_id: "j1" }) }] } })).toEqual({ job_id: "j1" });
    expect(() => parseToolResult({ result: { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "nope" }) }] } })).toThrow(/nope/);
  });
});

describe("blender shim", () => {
  it("routes -b to the cloud command and refuses a silent local fallback", () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-shim-"));
    const cloud = join(dir, "cloud");
    writeFileSync(cloud, "#!/bin/bash\necho CLOUD \"$@\"\n");
    chmodSync(cloud, 0o755);
    const shim = join(process.cwd(), "scripts/cloud-render/blender");
    const routed = spawnSync("bash", [shim, "-b", "scene.blend", "-f", "1"], { encoding: "utf8", env: { ...process.env, AVT_CLOUD_RENDER: cloud, AVT_BLENDER_LOCAL: "" } });
    expect(routed.status).toBe(0);
    expect(routed.stdout).toMatch(/CLOUD -- blender -b scene.blend -f 1/);
    const gui = spawnSync("bash", [shim], { encoding: "utf8", env: { ...process.env, AVT_BLENDER_LOCAL: "" } });
    expect(gui.status).toBe(2);
    expect(gui.stderr).toMatch(/gcp-l4-blender/);
    const versionBin = join(dir, "real-blender");
    writeFileSync(versionBin, "#!/bin/bash\necho BLENDER \"$@\"\n");
    chmodSync(versionBin, 0o755);
    const version = spawnSync("bash", [shim, "--version"], { encoding: "utf8", env: { ...process.env, AVT_BLENDER_REAL: versionBin, AVT_BLENDER_LOCAL: "" } });
    expect(version.status).toBe(0);
    expect(version.stdout).toMatch(/BLENDER --version/);
    const home = mkdtempSync(join(tmpdir(), "avt-shim-env-"));
    const confDir = join(home, ".config/avt");
    spawnSync("mkdir", ["-p", confDir]);
    writeFileSync(join(confDir, "cloud-render.env"), `AVT_BLENDER_REAL=${versionBin}\n`);
    const fromFile = spawnSync("bash", [shim, "--version"], { encoding: "utf8", env: { ...process.env, HOME: home, AVT_BLENDER_REAL: "", AVT_BLENDER_LOCAL: "" } });
    expect(fromFile.status).toBe(0);
    expect(fromFile.stdout).toMatch(/BLENDER --version/);
    const missing = spawnSync("bash", [shim, "-b", "scene.blend"], { encoding: "utf8", env: { ...process.env, AVT_CLOUD_RENDER: "", PATH: "/usr/bin", AVT_BLENDER_LOCAL: "", AVT_BLENDER_REAL: "" } });
    expect(missing.status).toBe(2);
    expect(missing.stderr).toMatch(/could not start|AVT_BLENDER_REAL/);
  });

  it("falls back to local Blender with a loud warning when the cloud CLI cannot start", () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-shim-fallback-"));
    const cloud = join(dir, "cloud");
    const real = join(dir, "real-blender");
    writeFileSync(cloud, "#!/bin/bash\necho 'SyntaxError: Unexpected token }' >&2\nexit 1\n");
    writeFileSync(real, "#!/bin/bash\necho LOCAL \"$@\"\n");
    chmodSync(cloud, 0o755);
    chmodSync(real, 0o755);
    const shim = join(process.cwd(), "scripts/cloud-render/blender");
    const fell = spawnSync("bash", [shim, "-b", "scene.blend", "-f", "1"], {
      encoding: "utf8",
      env: { ...process.env, AVT_CLOUD_RENDER: cloud, AVT_BLENDER_REAL: real, AVT_BLENDER_LOCAL: "" },
    });
    expect(fell.status).toBe(0);
    expect(fell.stdout).toMatch(/LOCAL -b scene.blend -f 1/);
    expect(fell.stderr).toMatch(/WARNING: falling back to the Mac's Blender/);
  });

  it("does not fall back when the cloud render itself fails", () => {
    const dir = mkdtempSync(join(tmpdir(), "avt-shim-render-"));
    const cloud = join(dir, "cloud");
    const real = join(dir, "real-blender");
    writeFileSync(cloud, "#!/bin/bash\necho 'avt-cloud-render: cloud render failed: boom' >&2\nexit 1\n");
    writeFileSync(real, "#!/bin/bash\necho LOCAL \"$@\"\n");
    chmodSync(cloud, 0o755);
    chmodSync(real, 0o755);
    const shim = join(process.cwd(), "scripts/cloud-render/blender");
    const failed = spawnSync("bash", [shim, "-b", "scene.blend"], {
      encoding: "utf8",
      env: { ...process.env, AVT_CLOUD_RENDER: cloud, AVT_BLENDER_REAL: real, AVT_BLENDER_LOCAL: "" },
    });
    expect(failed.status).toBe(1);
    expect(failed.stdout).not.toMatch(/LOCAL/);
    expect(failed.stderr).toMatch(/cloud render failed/);
  });
});
