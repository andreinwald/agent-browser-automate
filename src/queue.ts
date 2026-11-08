import { randomUUID } from "node:crypto";
import { appendFile, mkdir, open, readFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { RESULTS_PATH, STORAGE_DIR, TASKS_PATH } from "./config.js";

export type Task = {
  id: string;
  prompt: string;
  createdAt: string;
};

export type TaskResult = {
  id: string;
  prompt: string;
  status: "done" | "error";
  summary: string | null;
  steps: number;
  error?: string;
  startedAt: string;
  finishedAt: string;
};

export async function appendTask(prompt: string): Promise<Task> {
  const task: Task = {
    id: randomUUID(),
    prompt,
    createdAt: new Date().toISOString(),
  };
  await withFileLock(TASKS_PATH, async () => {
    await mkdir(STORAGE_DIR, { recursive: true });
    await appendFile(TASKS_PATH, `${JSON.stringify(task)}\n`);
  });
  return task;
}

export async function loadTasks(): Promise<Task[]> {
  return withFileLock(TASKS_PATH, async () => readJsonl<Task>(TASKS_PATH));
}

export async function loadDoneIds(): Promise<Set<string>> {
  const rows = await withFileLock(RESULTS_PATH, async () =>
    readJsonl<{ id?: string }>(RESULTS_PATH),
  );
  return new Set(rows.flatMap((row) => (typeof row.id === "string" ? [row.id] : [])));
}

export async function appendResult(result: TaskResult): Promise<void> {
  await withFileLock(RESULTS_PATH, async () => {
    await mkdir(STORAGE_DIR, { recursive: true });
    await appendFile(RESULTS_PATH, `${JSON.stringify(result)}\n`);
  });
}

async function readJsonl<T>(filePath: string): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(filePath, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
  const rows: T[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      rows.push(JSON.parse(trimmed) as T);
    } catch {
      // Ignore a torn or partial line.
    }
  }
  return rows;
}

async function withFileLock<T>(target: string, fn: () => Promise<T>): Promise<T> {
  await mkdir(path.dirname(target), { recursive: true });
  const lockPath = `${target}.lock`;
  const started = Date.now();
  for (;;) {
    try {
      const handle = await open(lockPath, "wx");
      try {
        return await fn();
      } finally {
        await handle.close();
        await unlink(lockPath).catch(() => undefined);
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      await stealStaleLock(lockPath);
      if (Date.now() - started > 30_000) {
        throw new Error(`Timed out waiting for ${path.basename(lockPath)}`);
      }
      await sleep(25);
    }
  }
}

async function stealStaleLock(lockPath: string): Promise<void> {
  try {
    const info = await stat(lockPath);
    if (Date.now() - info.mtimeMs > 10_000) {
      await unlink(lockPath);
    }
  } catch {
    // Lock disappeared between the failed create and the stat.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
