import "dotenv/config";
import { runAgent } from "./agent.js";
import { BrowserSession } from "./browser.js";
import { MAX_CONCURRENCY, MAX_RUN_MS, POLL_MS } from "./config.js";
import { promptWithHandoff, readHandoff } from "./handoff.js";
import { appendResult, ingestInbox, loadDoneIds, loadTasks, type Task } from "./queue.js";
import { errorRecord, taskTrace, workerTrace } from "./trace.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runTask(task: Task, headed: boolean): Promise<void> {
  const startedAt = new Date().toISOString();
  const session = new BrowserSession({ headed });
  const trace = taskTrace(task.id);
  const handoff = await readHandoff(task.id);
  await trace.write(handoff ? "resumed" : "received", {
    id: task.id,
    prompt: task.prompt,
    createdAt: task.createdAt,
    sessionId: session.sessionId,
    ...(handoff ? { handoff } : {}),
  });

  try {
    const result = await runAgent({
      session,
      taskId: task.id,
      prompt: promptWithHandoff(task.prompt, handoff),
      startedAt,
      trace,
      abortSignal: AbortSignal.timeout(MAX_RUN_MS),
    });
    const finished = Boolean(result.summary);
    const reason = finished
      ? "finish_task"
      : `stopped without finish_task (${result.finishReason})`;
    await appendResult({
      id: task.id,
      prompt: task.prompt,
      status: finished ? "done" : "error",
      summary: result.summary,
      steps: result.steps,
      ...(finished ? {} : { error: reason }),
      startedAt,
      finishedAt: new Date().toISOString(),
    });
    await trace.write("finished", {
      status: finished ? "done" : "error",
      reason,
      summary: result.summary,
      steps: result.steps,
      finishReason: result.finishReason,
    });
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
    await trace.write("finished", {
      status: "error",
      reason: message,
      error: errorRecord(err),
      summary: null,
      steps: 0,
    });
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
    void workerTrace().write("stopping", { reason: "signal" });
  };
  process.on("SIGINT", requestStop);
  process.on("SIGTERM", requestStop);

  globalThis.AI_SDK_LOG_WARNINGS = false;
  await workerTrace().write("started", { concurrency: MAX_CONCURRENCY });

  while (!stop) {
    await ingestInbox();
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

main().catch(async (err) => {
  await workerTrace().write("error", { error: errorRecord(err) }).catch(() => undefined);
  process.exit(1);
});
