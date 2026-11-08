import "dotenv/config";
import { runAgent } from "./agent.js";
import { BrowserSession } from "./browser.js";
import { MAX_CONCURRENCY, MAX_RUN_MS, POLL_MS, RESULTS_PATH, TASKS_PATH } from "./config.js";
import { appendResult, loadDoneIds, loadTasks, type Task } from "./queue.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTask(task: Task, headed: boolean): Promise<void> {
  const startedAt = new Date().toISOString();
  const session = new BrowserSession({ headed });
  console.error(`[task ${task.id}] start session=${session.sessionId}`);

  try {
    const result = await runAgent({
      session,
      prompt: task.prompt,
      abortSignal: AbortSignal.timeout(MAX_RUN_MS),
    });
    const finished = Boolean(result.summary);
    await appendResult({
      id: task.id,
      prompt: task.prompt,
      status: finished ? "done" : "error",
      summary: result.summary,
      steps: result.steps,
      ...(finished ? {} : { error: "stopped without finish_task" }),
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    console.error(`[task ${task.id}] ${finished ? "done" : "error"} steps=${result.steps}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await appendResult({
      id: task.id,
      prompt: task.prompt,
      status: "error",
      summary: null,
      steps: 0,
      error: message,
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    console.error(`[task ${task.id}] error: ${message}`);
  } finally {
    await session.close();
  }
}

async function main(): Promise<void> {
  const headed = process.argv.includes("--headed");
  const started = new Set<string>();
  const inflight = new Set<Promise<void>>();
  let stop = false;

  const requestStop = () => {
    if (stop) return;
    stop = true;
    console.error("[worker] stopping, waiting for running tasks");
  };
  process.on("SIGINT", requestStop);
  process.on("SIGTERM", requestStop);

  console.error(
    `[worker] concurrency=${MAX_CONCURRENCY} tasks=${TASKS_PATH} results=${RESULTS_PATH}`,
  );

  while (!stop) {
    const done = await loadDoneIds();
    const tasks = await loadTasks();
    for (const task of tasks) {
      if (stop || inflight.size >= MAX_CONCURRENCY) break;
      if (started.has(task.id) || done.has(task.id)) continue;
      started.add(task.id);
      const job = runTask(task, headed).finally(() => {
        inflight.delete(job);
      });
      inflight.add(job);
    }
    await sleep(POLL_MS);
  }

  await Promise.all(inflight);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
