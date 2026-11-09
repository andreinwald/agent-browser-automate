import path from "node:path";

/** Agent loop limits (not loaded from .env). */
export const MAX_STEPS = 80;
export const MAX_RUN_MS = 600_000;
export const MAX_CONCURRENCY = 3;
export const POLL_MS = 500;

/** Persistent files. Override the directory with STORAGE_DIR (Docker sets /storage). */
export const STORAGE_DIR = process.env.STORAGE_DIR?.trim() || "storage";
export const INBOX_DIR = path.join(STORAGE_DIR, "inbox");
export const TASKS_PATH = path.join(STORAGE_DIR, "tasks.jsonl");
export const RESULTS_PATH = path.join(STORAGE_DIR, "results.jsonl");
export const KILL_PATH = path.join(STORAGE_DIR, "kill");
export const WORKER_TRACE_PATH = path.join(STORAGE_DIR, "worker.jsonl");

export function runDir(taskId: string): string {
  if (!/^[\w-]+$/.test(taskId)) {
    throw new Error(`Invalid task id: ${taskId}`);
  }
  return path.join(STORAGE_DIR, "runs", taskId);
}
