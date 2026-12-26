import Anthropic from "@anthropic-ai/sdk";
import { env } from "../env.js";
import { logger } from "../logger.js";

export type ResolvedLlmProvider = "gemini" | "anthropic" | "openai-compatible" | "none";

export interface LlmCallOptions {
  tier: "cheap" | "smart";
  systemPrompt?: string;
  userPrompt: string;
  jsonMode?: boolean;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmCallResponse {
  provider: Exclude<ResolvedLlmProvider, "none">;
  model: string;
  text: string;
  inputTokens: number;
  outputTokens: number;
}

let anthropicClient: Anthropic | null = null;
function getAnthropicClient(): Anthropic {
  if (!anthropicClient) {
    anthropicClient = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  }
  return anthropicClient;
}

export function resolveActiveLlmProvider(): ResolvedLlmProvider {
  if (env.LLM_PROVIDER === "gemini") {
    return env.GEMINI_API_KEY ? "gemini" : "none";
  }
  if (env.LLM_PROVIDER === "anthropic") {
    return env.ANTHROPIC_API_KEY ? "anthropic" : "none";
  }
  if (env.LLM_PROVIDER === "openai-compatible") {
    return env.OPENAI_API_KEY || env.OPENAI_BASE_URL ? "openai-compatible" : "none";
  }
  // Auto-select priority: Gemini -> Anthropic -> OpenAI-compatible
  if (env.GEMINI_API_KEY) return "gemini";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  if (env.OPENAI_API_KEY || env.OPENAI_BASE_URL) return "openai-compatible";
  return "none";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let geminiQuotaCooldownUntil = 0;
let consecutiveGemini429 = 0;

async function callGemini(options: LlmCallOptions): Promise<LlmCallResponse> {
  if (Date.now() < geminiQuotaCooldownUntil) {
    const err = new Error("Gemini quota cooldown active; falling back cleanly");
    (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
    throw err;
  }

  const model = options.tier === "smart" ? env.GEMINI_SMART_MODEL : env.GEMINI_CHEAP_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body: Record<string, unknown> = {
    contents: [
      {
        role: "user",
        parts: [{ text: options.userPrompt }],
      },
    ],
    generationConfig: {
      temperature: options.temperature ?? 0.1,
      maxOutputTokens: options.maxTokens ?? 800,
      ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };

  if (options.systemPrompt) {
    body.systemInstruction = {
      parts: [{ text: options.systemPrompt }],
    };
  }

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 429) {
        const raw429 = await res.text();
        consecutiveGemini429 += 1;
        const isQuotaExhausted = /exceeded your current quota|quota/i.test(raw429);
        if (isQuotaExhausted || consecutiveGemini429 >= 2) {
          geminiQuotaCooldownUntil = Date.now() + 5 * 60_000;
          logger.warn(
            { model, consecutiveGemini429, cooldownSec: 300 },
            "Gemini rate/quota limit reached; activating 5m fast-fallback cooldown"
          );
          const err = new Error(`Gemini API HTTP 429: ${raw429.slice(0, 200)}`);
          (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
          throw err;
        }
        if (attempt < 2) {
          const backoffMs = 1500 * (attempt + 1) + Math.random() * 500;
          logger.warn({ status: res.status, model, attempt, backoffMs }, "Gemini transient rate limit; backing off");
          await sleep(backoffMs);
          continue;
        }
        const err = new Error(`Gemini API HTTP 429: ${raw429.slice(0, 200)}`);
        (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
        throw err;
      }

      if (res.status >= 500) {
        if (attempt < 2) {
          const backoffMs = 1500 * (attempt + 1) + Math.random() * 500;
          logger.warn({ status: res.status, model, attempt, backoffMs }, "Gemini transient 5xx; backing off");
          await sleep(backoffMs);
          continue;
        }
      }

      const raw = await res.text();
      if (!res.ok) {
        const err = new Error(`Gemini API HTTP ${res.status}: ${raw.slice(0, 300)}`);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) {
          (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
        }
        throw err;
      }

      consecutiveGemini429 = 0;

      const data = JSON.parse(raw) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };

      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      return {
        provider: "gemini",
        model,
        text,
        inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (err) {
      clearTimeout(timer);
      if ((err as Error & { nonRetryable?: boolean })?.nonRetryable) {
        throw err;
      }
      if (attempt < 2) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }

  throw new Error("Gemini call exhausted retries");
}

async function callAnthropic(options: LlmCallOptions): Promise<LlmCallResponse> {
  const model = options.tier === "smart" ? env.SMART_MODEL : env.CHEAP_MODEL;
  const client = getAnthropicClient();
  const response = await client.messages.create({
    model,
    max_tokens: options.maxTokens ?? 800,
    temperature: options.temperature ?? 0.1,
    ...(options.systemPrompt ? { system: options.systemPrompt } : {}),
    messages: [{ role: "user", content: options.userPrompt }],
  });

  const block = response.content.find((b) => b.type === "text");
  return {
    provider: "anthropic",
    model,
    text: block && block.type === "text" ? block.text.trim() : "",
    inputTokens: response.usage?.input_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
  };
}

async function callOpenAiCompatible(options: LlmCallOptions): Promise<LlmCallResponse> {
  const baseUrl = (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model =
    options.tier === "smart"
      ? env.OPENAI_SMART_MODEL || env.SMART_MODEL
      : env.OPENAI_CHEAP_MODEL || env.CHEAP_MODEL;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (env.OPENAI_API_KEY) {
    headers.Authorization = `Bearer ${env.OPENAI_API_KEY}`;
  }

  const messages: Array<{ role: string; content: string }> = [];
  if (options.systemPrompt) messages.push({ role: "system", content: options.systemPrompt });
  messages.push({ role: "user", content: options.userPrompt });

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages,
      temperature: options.temperature ?? 0.1,
      max_tokens: options.maxTokens ?? 800,
      ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`OpenAI-compatible API HTTP ${res.status}: ${raw.slice(0, 300)}`);
  }

  const data = JSON.parse(raw) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  return {
    provider: "openai-compatible",
    model,
    text: data.choices?.[0]?.message?.content?.trim() ?? "",
    inputTokens: data.usage?.prompt_tokens ?? 0,
    outputTokens: data.usage?.completion_tokens ?? 0,
  };
}

export async function callLlm(options: LlmCallOptions): Promise<LlmCallResponse | null> {
  const provider = resolveActiveLlmProvider();
  if (provider === "none") return null;

  switch (provider) {
    case "gemini":
      return callGemini(options);
    case "anthropic":
      return callAnthropic(options);
    case "openai-compatible":
      return callOpenAiCompatible(options);
  }
}
