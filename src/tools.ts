import { tool } from "ai";
import { z } from "zod";
import { truncateOutput, type BrowserSession } from "./browser.js";
import { errorRecord, type Trace } from "./trace.js";

export function createBrowserTools(session: BrowserSession, trace: Trace) {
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
        await trace.write("tool", {
          name: "browser",
          description,
          command,
          args,
          output,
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

  const finish_task = tool({
    description:
      "Call when the user's task is complete. Provide a concise summary of what you did and the outcome.",
    inputSchema: z.object({
      summary: z.string().describe("Final result for the user"),
    }),
    // No execute — stops the agent loop when the model calls this tool.
  });

  return { browser, finish_task };
}

export type AgentTools = ReturnType<typeof createBrowserTools>;
