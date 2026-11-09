import "dotenv/config";
import { access } from "node:fs/promises";
import { runAgent } from "./agent.js";
import { BrowserSession } from "./browser.js";
import { KILL_PATH, MAX_CONCURRENCY, MAX_RUN_MS, POLL_MS } from "./config.js";
import { promptWithHandoff, readHandoff } from "./handoff.js";
import { appendResult, ingestInbox, loadDoneIds, loadTasks, type Task } from "./queue.js";
import { errorRecord, taskTrace, workerTrace } from "./trace.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function killFileExists(): Promise<boolean> {
  try {
    await access(KILL_PATH);
    return true;
  } catch {
    return false;
  }
}

async function runTask(task: Task, headed: boolean, killSignal: AbortSignal): Promise<boolean> {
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
      abortSignal: AbortSignal.any([AbortSignal.timeout(MAX_RUN_MS), killSignal]),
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
    return false;
  } catch (err) {
    if (killSignal.aborted) {
      await trace.write("stopped", { reason: "kill" });
      return false;
    }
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
    return false;
  } finally {
    await session.close();
  }
}

async function killUnfinishedTasks(): Promise<void> {
  const done = await loadDoneIds();
  const tasks = await loadTasks();
  const finishedAt = new Date().toISOString();
  for (const task of tasks) {
    if (done.has(task.id)) continue;
    await appendResult({
      id: task.id,
      prompt: task.prompt,
      status: "error",
      summary: null,
      steps: 0,
      error: "killed",
      startedAt: finishedAt,
      finishedAt,
    });
    done.add(task.id);
  }
}

async function main(): Promise<void> {
  const headed = process.argv.includes("--headed");
  const started = new Set<string>();
  const inflight = new Set<Promise<boolean>>();
  let stop = false;
  let killController = new AbortController();
  let killed = false;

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
    if (await killFileExists()) {
      if (!killed) {
        killed = true;
        killController.abort();
        await ingestInbox();
        await killUnfinishedTasks();
        await workerTrace().write("killed", {});
      }
      await sleep(POLL_MS);
      continue;
    }
    if (killed) {
      killed = false;
      killController = new AbortController();
      await workerTrace().write("resumed", {});
    }

    await ingestInbox();
    const done = await loadDoneIds();
    const tasks = await loadTasks();
    const killSignal = killController.signal;
    for (const task of tasks) {
      if (stop || inflight.size >= MAX_CONCURRENCY) break;
      if (started.has(task.id) || done.has(task.id)) continue;
      started.add(task.id);
      const job = runTask(task, headed, killSignal).finally(() => {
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
