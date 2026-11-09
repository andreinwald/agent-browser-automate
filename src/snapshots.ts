import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { truncateOutput } from "./browser.js";
import { runDir } from "./config.js";
import { noteSnapshotText } from "./trace.js";

export async function storeSnapshot(taskId: string, text: string): Promise<string> {
  const dir = path.join(runDir(taskId), "snapshots");
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(":", "-");
  let name = `${stamp}.txt`;
  for (let n = 2; ; n += 1) {
    try {
      await writeFile(path.join(dir, name), text, { flag: "wx" });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      name = `${stamp}-${n}.txt`;
    }
  }
  const relative = `snapshots/${name}`;
  const marker = `[snapshot ${relative}]`;
  noteSnapshotText(text, marker);
  const shownToModel = truncateOutput(text);
  if (shownToModel !== text) noteSnapshotText(shownToModel, marker);
  return relative;
}
