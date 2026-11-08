import path from "node:path";

/** Agent loop limits (not loaded from .env). */
export const MAX_STEPS = 80;
export const MAX_RUN_MS = 600_000;
export const MAX_CONCURRENCY = 3;
export const POLL_MS = 500;

/** Persistent files. Override the directory with STATE_DIR (Docker sets /state). */
export const STATE_DIR = process.env.STATE_DIR?.trim() || "state";
export const TASKS_PATH = path.join(STATE_DIR, "tasks.jsonl");
export const RESULTS_PATH = path.join(STATE_DIR, "results.jsonl");
export const TRACES_DIR = path.join(STATE_DIR, "traces");
