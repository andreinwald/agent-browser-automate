import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

export function createLlmModel(): LanguageModel {
  const apiKey = process.env.LLM_API_KEY?.trim();
  const modelId = process.env.LLM_MODEL?.trim();
  const baseURL =
    process.env.LLM_BASE_URL?.trim() ?? "https://api.openai.com/v1";

  if (!apiKey) {
    throw new Error("Missing LLM_API_KEY. Copy .env.example to .env and set your API key.");
  }
  if (!modelId) {
    throw new Error("Missing LLM_MODEL. Set the model id your endpoint expects.");
  }

  const provider = createOpenAICompatible({
    name: "llm",
    baseURL,
    apiKey,
  });

  return provider(modelId);
}
