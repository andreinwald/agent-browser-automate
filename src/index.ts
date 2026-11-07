import "dotenv/config";
import { runAgent } from "./agent.js";
import { BrowserSession } from "./browser.js";

function parseCli(argv: string[]): { prompt: string; headed: boolean } {
  const args = [...argv];
  let headed = false;
  const filtered: string[] = [];

  for (const arg of args) {
    if (arg === "--headed") {
      headed = true;
      continue;
    }
    filtered.push(arg);
  }

  const prompt = filtered.join(" ").trim();
  if (!prompt) {
    console.error(`Usage: npm run dev -- [--headed] "<task prompt>"`);
    process.exit(1);
  }

  return { prompt, headed };
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 1) return fallback;
  return n;
}

async function main(): Promise<void> {
  const { prompt, headed } = parseCli(process.argv.slice(2));
  const maxRunMs = envInt("MAX_RUN_MS", 600_000);
  const session = new BrowserSession({ headed });
  const abort = AbortSignal.timeout(maxRunMs);

  console.error(`[agent] session=${session.sessionId} headed=${headed}`);
  console.error(`[agent] task: ${prompt}`);
  console.error(`[agent] timeout=${maxRunMs}ms`);

  try {
    const result = await runAgent({
      session,
      prompt,
      abortSignal: abort,
      onStep: ({ stepNumber, text }) => {
        const preview = text?.replace(/\s+/g, " ").trim().slice(0, 120);
        console.error(
          `[step ${stepNumber}]${preview ? ` ${preview}${text && text.length > 120 ? "…" : ""}` : ""}`,
        );
      },
    });

    if (result.summary) {
      console.log(result.summary);
    } else {
      console.error(
        `[agent] Stopped after ${result.steps} step(s) without finish_task.`,
      );
      process.exitCode = 2;
    }
  } finally {
    await session.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
