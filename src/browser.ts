import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import path from "node:path";

const MAX_OUTPUT_CHARS = 24_000;

export const ALLOWED_COMMANDS = new Set([
  "open",
  "back",
  "forward",
  "reload",
  "snapshot",
  "get",
  "click",
  "dblclick",
  "fill",
  "type",
  "press",
  "hover",
  "focus",
  "select",
  "check",
  "uncheck",
  "scroll",
  "find",
  "wait",
  "screenshot",
  "tab",
]);

function resolveAgentBrowserBin(): string {
  const require = createRequire(import.meta.url);
  const pkgJson = require.resolve("agent-browser/package.json");
  const pkgDir = path.dirname(pkgJson);
  return path.join(pkgDir, "bin", "agent-browser.js");
}

export class BrowserSession {
  readonly sessionId: string;
  private readonly headed: boolean;
  private readonly launcher: string;

  constructor(options: { headed?: boolean; sessionId?: string } = {}) {
    this.sessionId = options.sessionId ?? randomUUID();
    this.headed = options.headed ?? false;
    this.launcher = resolveAgentBrowserBin();
  }

  async exec(command: string, args: string[] = []): Promise<string> {
    if (!ALLOWED_COMMANDS.has(command)) {
      throw new Error(`Browser command not allowed: ${command}`);
    }

    const normalized = normalizeArgs(command, args);
    const cliArgs = [
      "--session",
      this.sessionId,
      ...(this.headed ? ["--headed"] : []),
      command,
      ...normalized,
    ];

    return runProcess(this.launcher, cliArgs);
  }

  async close(): Promise<void> {
    try {
      await runProcess(this.launcher, ["--session", this.sessionId, "close"]);
    } catch {
      // Session may already be closed or never opened.
    }
  }
}

function normalizeArgs(command: string, args: string[]): string[] {
  if (command === "snapshot") {
    const next = [...args];
    if (!next.includes("-i") && !next.includes("--interactive")) {
      next.unshift("-i");
    }
    return next;
  }
  return args;
}

function runProcess(launcher: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [launcher, ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      const combined = stdout + (stderr ? `\n[stderr]\n${stderr}` : "");
      if (code !== 0) {
        reject(
          new Error(
            truncate(
              `agent-browser exited ${code}\n${combined.trim() || "(no output)"}`,
            ),
          ),
        );
        return;
      }
      resolve(truncate(combined.trim() || "(no output)"));
    });
  });
}

function truncate(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n…(output truncated)`;
}
