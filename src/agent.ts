import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ToolLoopAgent,
  hasToolCall,
  isStepCount,
  type StopCondition,
} from "ai";
import { MAX_STEPS } from "./config.js";
import { createLlmModel } from "./llm.js";
import { createBrowserTools } from "./tools.js";
import type { BrowserSession } from "./browser.js";

const SYSTEM_INSTRUCTIONS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "system.md"),
  "utf8",
).trim();

export type RunAgentOptions = {
  session: BrowserSession;
  prompt: string;
  abortSignal?: AbortSignal;
};

export type RunAgentResult = {
  summary: string | null;
  steps: number;
};

export async function runAgent(options: RunAgentOptions): Promise<RunAgentResult> {
  const { session, prompt, abortSignal } = options;
  const model = createLlmModel();
  const tools = createBrowserTools(session);
  const stopWhen: StopCondition<typeof tools>[] = [
    hasToolCall("finish_task"),
    isStepCount(MAX_STEPS),
  ];

  const agent = new ToolLoopAgent({
    model,
    instructions: SYSTEM_INSTRUCTIONS,
    tools,
    toolChoice: "required",
    // Chat Completions + tools on many gateways (e.g. gpt-6-luna) require no reasoning.
    reasoning: "none",
    providerOptions: {
      llm: {
        reasoningEffort: "none",
      },
    },
    stopWhen,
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
