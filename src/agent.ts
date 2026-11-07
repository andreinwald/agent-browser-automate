import {
  ToolLoopAgent,
  hasToolCall,
  isStepCount,
  type StopCondition,
} from "ai";
import { createLlmModel } from "./llm.js";
import { createBrowserTools } from "./tools.js";
import type { BrowserSession } from "./browser.js";

const SYSTEM_INSTRUCTIONS = `You are a browser automation agent. You complete the user's task using only the browser tool and finish_task.

Rules:
- After opening or changing a page, run snapshot before using @e refs from an older snapshot.
- Prefer refs from the latest snapshot (e.g. @e1) for clicks and fills.
- Take a new snapshot after navigation, submits, or when an action might have changed the page.
- Work step by step until the task is done, then call finish_task with a clear summary.
- You cannot run arbitrary shell commands; only allowed browser subcommands via the browser tool.
- If stuck, try an alternative selector or navigation path before giving up.`;

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 1) return fallback;
  return n;
}

export type RunAgentOptions = {
  session: BrowserSession;
  prompt: string;
  abortSignal?: AbortSignal;
  onStep?: (info: { stepNumber: number; text?: string }) => void;
};

export type RunAgentResult = {
  summary: string | null;
  steps: number;
};

export async function runAgent(options: RunAgentOptions): Promise<RunAgentResult> {
  const { session, prompt, abortSignal, onStep } = options;
  const model = createLlmModel();
  const tools = createBrowserTools(session);
  const maxSteps = envInt("MAX_STEPS", 80);

  const stopWhen: StopCondition<typeof tools>[] = [
    hasToolCall("finish_task"),
    isStepCount(maxSteps),
  ];

  let stepNumber = 0;

  const agent = new ToolLoopAgent({
    model,
    instructions: SYSTEM_INSTRUCTIONS,
    tools,
    toolChoice: "required",
    stopWhen,
    onStepEnd: (event) => {
      stepNumber += 1;
      onStep?.({ stepNumber, text: event.text });
    },
  });

  const result = await agent.generate({
    prompt,
    abortSignal,
  });

  const finish = findFinishTaskCall(result);

  return {
    summary: finish?.summary ?? null,
    steps: result.steps.length,
  };
}

function findFinishTaskCall(result: {
  steps: Array<{ toolCalls?: Array<{ toolName: string; input: unknown }> }>;
  staticToolCalls?: Array<{ toolName: string; input: unknown }>;
}): { summary: string } | undefined {
  for (const step of result.steps) {
    for (const part of step.toolCalls ?? []) {
      const summary = summaryFromFinishInput(part);
      if (part.toolName === "finish_task" && summary) {
        return { summary };
      }
    }
  }

  for (const call of result.staticToolCalls ?? []) {
    const summary = summaryFromFinishInput(call);
    if (call.toolName === "finish_task" && summary) {
      return { summary };
    }
  }

  return undefined;
}

function summaryFromFinishInput(part: {
  toolName: string;
  input: unknown;
}): string | undefined {
  if (part.toolName !== "finish_task" || typeof part.input !== "object" || !part.input) {
    return undefined;
  }
  const summary = (part.input as { summary?: unknown }).summary;
  return typeof summary === "string" ? summary : undefined;
}
