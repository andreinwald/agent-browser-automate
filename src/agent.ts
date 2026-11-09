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
import { errorRecord, jsonClone, type Trace } from "./trace.js";
import { createBrowserTools } from "./tools.js";
import type { BrowserSession } from "./browser.js";

const SYSTEM_INSTRUCTIONS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "system.md"),
  "utf8",
).trim();

export type RunAgentOptions = {
  session: BrowserSession;
  taskId: string;
  prompt: string;
  startedAt: string;
  trace: Trace;
  abortSignal?: AbortSignal;
};

export type RunAgentResult = {
  summary: string | null;
  steps: number;
  finishReason: string;
};

export async function runAgent(options: RunAgentOptions): Promise<RunAgentResult> {
  const { session, taskId, prompt, startedAt, trace, abortSignal } = options;
  const startedMs = Date.parse(startedAt);
  const tools = createBrowserTools(session, trace, taskId);
  const stopWhen: StopCondition<typeof tools>[] = [
    hasToolCall("finish_task"),
    isStepCount(MAX_STEPS),
  ];

  let sentMessages: unknown[] = [];
  const addedMessages = (current: unknown): unknown[] => {
    const messages = Array.isArray(current) ? (jsonClone(current) as unknown[]) : [];
    let same = 0;
    const limit = Math.min(sentMessages.length, messages.length);
    for (; same < limit; same += 1) {
      if (JSON.stringify(sentMessages[same]) !== JSON.stringify(messages[same])) break;
    }
    const added = messages.slice(same);
    sentMessages = messages;
    return added;
  };

  const agent = new ToolLoopAgent({
    model: createLlmModel(),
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
    prepareStep: ({ stepNumber, messages }) => {
      if (stepNumber === 0) return {};
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
      return {
        messages: [
          ...messages.filter((message) => !isTaskTimeMessage(message)),
          {
            role: "user",
            content: `Task time: ${elapsedSeconds} seconds since this task started.`,
          },
        ],
      };
    },
    include: {
      requestBody: false,
      requestMessages: false,
      responseBody: true,
    },
    onLanguageModelCallStart: async (event) => {
      const messages = addedMessages(event.messages);
      await trace.write("llm_request", {
        call: jsonClone({ ...event, messages }),
      });
    },
    onLanguageModelCallEnd: async (event) => {
      await trace.write("llm_response", { call: jsonClone(event) });
    },
    onStepEnd: async (step) => {
      await trace.write("llm_http", {
        stepNumber: step.stepNumber,
        finishReason: step.finishReason,
        rawFinishReason: step.rawFinishReason,
        text: step.text,
        reasoningText: step.reasoningText,
        toolCalls: jsonClone(step.toolCalls),
        toolResults: jsonClone(step.toolResults),
        warnings: jsonClone(step.warnings),
        response: jsonClone(step.response),
      });
    },
    onStepError: async (event) => {
      const messages = addedMessages(event.messages);
      await trace.write("step_error", {
        callId: event.callId,
        stepNumber: event.stepNumber,
        provider: event.provider,
        modelId: event.modelId,
        ...(messages.length > 0 ? { messages } : {}),
        error: errorRecord(event.error),
      });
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
    finishReason: result.finishReason,
  };
}

function isTaskTimeMessage(message: { role: string; content: unknown }): boolean {
  return (
    message.role === "user" &&
    typeof message.content === "string" &&
    message.content.startsWith("Task time:")
  );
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
