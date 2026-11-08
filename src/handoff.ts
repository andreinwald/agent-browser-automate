import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { runDir } from "./config.js";

export type Handoff = {
  url: string;
  done: string;
  left: string;
  doNotRepeat: string;
  updatedAt: string;
};

export function handoffPath(taskId: string): string {
  return path.join(runDir(taskId), "handoff.json");
}

export async function readHandoff(taskId: string): Promise<Handoff | null> {
  let text: string;
  try {
    text = await readFile(handoffPath(taskId), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object") return null;
  const note = parsed as Partial<Handoff>;
  if (typeof note.url !== "string" || typeof note.done !== "string" || typeof note.left !== "string") {
    return null;
  }
  return {
    url: note.url,
    done: note.done,
    left: note.left,
    doNotRepeat: typeof note.doNotRepeat === "string" ? note.doNotRepeat : "",
    updatedAt: typeof note.updatedAt === "string" ? note.updatedAt : "",
  };
}

export async function writeHandoff(
  taskId: string,
  note: Omit<Handoff, "updatedAt">,
): Promise<Handoff> {
  const handoff: Handoff = { ...note, updatedAt: new Date().toISOString() };
  const target = handoffPath(taskId);
  const tmp = `${target}.tmp`;
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(tmp, `${JSON.stringify(handoff, null, 2)}\n`);
  await rename(tmp, target);
  return handoff;
}

export function promptWithHandoff(prompt: string, handoff: Handoff | null): string {
  if (!handoff) return prompt;
  return [
    prompt,
    "",
    "Handoff from the previous run. The browser was closed, so every old @e ref is invalid. Open the URL and snapshot before you click or fill.",
    `URL: ${handoff.url}`,
    `Already done: ${handoff.done}`,
    `Still left: ${handoff.left}`,
    `Do not repeat: ${handoff.doNotRepeat || "(nothing)"}`,
  ].join("\n");
}
