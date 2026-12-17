import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  exportXmeml,
  importEdlCsv,
  planRender,
  sequenceFromRows,
  sequenceToRows,
  YSL_PROJECT_ID,
} from "../../../../supabase/functions/_shared/editModel";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** The cold open as a saved cut with a song: fixed ids, so everything made from it is the same on every run. */
export function songOnlyCut() {
  const csv = readFileSync(resolve("src/lib/editor/__fixtures__/edl_v1_coldopen.csv"), "utf8");
  const seq = importEdlCsv(csv, { projectId: YSL_PROJECT_ID, name: "cold" });
  seq.id = ID(1);
  seq.songAssetId = ID(2);
  const renamed = new Map(seq.clips.map((c, i) => [c.id, ID(100 + i)]));
  seq.clips = seq.clips.map((c) => ({ ...c, id: renamed.get(c.id)! }));
  seq.markers = seq.markers.map((m, i) => ({ ...m, id: ID(500 + i) }));
  return seq;
}

/** Everything a song-only cut turns into: the render commands, the Premiere XML, the rows saved and read back. */
export function songOnlyOutputs() {
  const seq = songOnlyCut();
  const media = Object.fromEntries(
    seq.clips
      .filter((c) => c.track === "V1" && c.assetId)
      .map((c) => [c.assetId!, `/tmp/${c.shotKey}.mp4`]),
  );
  const plan = (songDurationSeconds: number | null, songPath: string | null) =>
    planRender(seq, { kind: "final", media, songPath, songDurationSeconds }).argv;
  const rows = sequenceToRows(seq, ID(3));
  return {
    render: plan(201.874313, "/tmp/song.wav"),
    renderSongRunsOut: plan(40, "/tmp/song.wav"),
    renderNoSong: plan(null, null),
    xml: exportXmeml([seq]),
    rows,
    read: sequenceFromRows(rows.sequence, rows.clips, rows.markers),
  };
}
