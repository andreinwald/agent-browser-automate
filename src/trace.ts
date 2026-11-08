import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { TRACES_DIR } from "./config.js";

const REDACT_KEYS =
  /^(api[-_]?key|authorization|proxy-authorization|cookie|set-cookie|secret|password|access[-_]?token|refresh[-_]?token)$/i;

const tails = new Map<string, Promise<void>>();

export type Trace = {
  write(event: string, data?: Record<string, unknown>): Promise<void>;
};

export function taskTrace(taskId: string): Trace {
  return openTrace(path.join(TRACES_DIR, `${taskId}.jsonl`));
}

export function workerTrace(): Trace {
  return openTrace(path.join(TRACES_DIR, "worker.jsonl"));
}

export function errorRecord(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack };
  }
  return { message: String(err) };
}

function openTrace(filePath: string): Trace {
  return {
    async write(event, data = {}) {
      let line: string;
      try {
        line = `${JSON.stringify({
          ts: new Date().toISOString(),
          event,
          ...cloneRecord(data),
        })}\n`;
      } catch (err) {
        line = `${JSON.stringify({
          ts: new Date().toISOString(),
          event: "trace_error",
          failedEvent: event,
          ...errorRecord(err),
        })}\n`;
      }

      const prev = tails.get(filePath) ?? Promise.resolve();
      const next = prev.catch(() => undefined).then(async () => {
        await mkdir(path.dirname(filePath), { recursive: true });
        await appendFile(filePath, line);
      });
      tails.set(filePath, next);
      return next;
    },
  };
}

function cloneRecord(data: Record<string, unknown>): Record<string, unknown> {
  const cloned = jsonClone(data);
  if (cloned && typeof cloned === "object" && !Array.isArray(cloned)) {
    return cloned as Record<string, unknown>;
  }
  return { value: cloned };
}

export function jsonClone(value: unknown): unknown {
  try {
    const encoded = JSON.stringify(value, replacer());
    if (encoded === undefined) return null;
    return JSON.parse(encoded) as unknown;
  } catch (err) {
    return { unserializable: errorRecord(err) };
  }
}

function replacer(): (key: string, val: unknown) => unknown {
  const seen = new WeakSet<object>();
  return (key, val) => {
    if (key && REDACT_KEYS.test(key)) return "[redacted]";
    if (typeof val === "bigint") return val.toString();
    if (typeof val === "function" || typeof val === "symbol") return undefined;
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean" || val == null) {
      return val;
    }
    if (val instanceof Error) {
      return { name: val.name, message: val.message, stack: val.stack };
    }
    if (ArrayBuffer.isView(val)) {
      return Buffer.from(val.buffer, val.byteOffset, val.byteLength).toString("utf8");
    }
    if (typeof val === "object") {
      if (seen.has(val)) return "[circular]";
      seen.add(val);
    }
    return val;
  };
}
