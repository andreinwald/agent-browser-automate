import { tool } from "ai";
import { z } from "zod";
import { truncateOutput, type BrowserSession } from "./browser.js";
import { writeHandoff } from "./handoff.js";
import { storeSnapshot } from "./snapshots.js";
import { errorRecord, type Trace } from "./trace.js";

export function createBrowserTools(session: BrowserSession, trace: Trace, taskId: string) {
  const browser = tool({
    description: `Run one agent-browser command. Always include description (intent in a few words). Workflow: open a URL, snapshot -i to get @e refs, interact with refs, re-snapshot after navigation or DOM changes. Commands: navigate/read (open, back, forward, reload, snapshot, get); interact (click, fill, type, press, hover, focus, select, check, uncheck, scroll, find); wait/screenshot; tab.`,
    inputSchema: z.object({
      description: z
        .string()
        .min(1)
        .describe(
          "Required. A few words on what you are trying to achieve with this command.",
        ),
      command: z
        .string()
        .describe("agent-browser subcommand, e.g. open, snapshot, click, fill"),
      args: z
        .array(z.string())
        .default([])
        .describe("Arguments for the subcommand, e.g. [\"https://example.com\"] or [\"@e1\"]"),
    }),
    execute: async ({ description, command, args }) => {
      try {
        const output = await session.exec(command, args);
        const snapshot = command === "snapshot" ? await storeSnapshot(taskId, output) : undefined;
        await trace.write("tool", {
          name: "browser",
          description,
          command,
          args,
          ...(snapshot ? { snapshot } : { output }),
        });
        return { output: truncateOutput(output) };
      } catch (err) {
        await trace.write("tool_error", {
          name: "browser",
          description,
          command,
          args,
          error: errorRecord(err),
        });
        if (err instanceof Error) {
          throw new Error(truncateOutput(err.message));
        }
        throw err;
      }
    },
  });

  const handoff = tool({
    description:
      "Leave a short note for a restarted run. The old tab will be gone. Call this when progress changes, and before any action that must not happen twice.",
    inputSchema: z.object({
      url: z.string().min(1).describe("Page to open if the run restarts"),
      done: z.string().min(1).describe("What is already finished"),
      left: z.string().min(1).describe("What remains"),
      doNotRepeat: z
        .string()
        .describe("Actions that already happened and must not be repeated. Empty if none."),
    }),
    execute: async (note) => {
      const saved = await writeHandoff(taskId, note);
      await trace.write("handoff", { handoff: saved });
      return { saved: true };
    },
  });

  const sleep = tool({
    description: "Wait for a number of seconds before the next action.",
    inputSchema: z.object({
      seconds: z.number().positive().describe("How many seconds to wait"),
    }),
    execute: async ({ seconds }, { abortSignal }) => {
      await trace.write("tool", { name: "sleep", seconds });
      await waitSeconds(seconds, abortSignal);
      return { sleptSeconds: seconds };
    },
  });

  const finish_task = tool({
    description:
      "Call when the user's task is complete. Provide a concise summary of what you did and the outcome.",
    inputSchema: z.object({
      summary: z.string().describe("Final result for the user"),
    }),
    // No execute — stops the agent loop when the model calls this tool.
  });

  return { browser, sleep, handoff, finish_task };
}

function waitSeconds(seconds: number, abortSignal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(finish, seconds * 1000);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortSignal?.reason ?? new Error("aborted"));
    };
    function finish() {
      abortSignal?.removeEventListener("abort", onAbort);
      resolve();
    }
    if (abortSignal?.aborted) {
      onAbort();
      return;
    }
    abortSignal?.addEventListener("abort", onAbort, { once: true });
  });
}

export type AgentTools = ReturnType<typeof createBrowserTools>;
