import "dotenv/config";
import { runAgent } from "./agent.js";
import { BrowserSession } from "./browser.js";
import { MAX_RUN_MS } from "./config.js";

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

async function main(): Promise<void> {
  const { prompt, headed } = parseCli(process.argv.slice(2));
  const session = new BrowserSession({ headed });
  const abort = AbortSignal.timeout(MAX_RUN_MS);

  console.error(`[agent] session=${session.sessionId} headed=${headed}`);
  console.error(`[agent] task: ${prompt}`);
  console.error(`[agent] timeout=${MAX_RUN_MS}ms`);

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
