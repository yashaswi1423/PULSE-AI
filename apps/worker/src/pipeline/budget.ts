import type { Db } from "mongodb";
import { nowUtc, utcDateKey } from "@pulseai/shared";
import { env } from "../env.js";

// Conservative token cost estimates (USD per 1M tokens) for budget cap accounting
const RATES = {
  gemini: { cheapIn: 0.1, cheapOut: 0.4, smartIn: 0.3, smartOut: 2.5 },
  anthropic: { cheapIn: 0.8, cheapOut: 4.0, smartIn: 3.0, smartOut: 15.0 },
  "openai-compatible": { cheapIn: 0.25, cheapOut: 1.0, smartIn: 2.0, smartOut: 8.0 },
} as const;

export interface DailyBudgetRecord {
  dateUtc: string;
  inputTokens: number;
  outputTokens: number;
  estimatedUsd: number;
  callCount: number;
  capReached: boolean;
  updatedAt: Date;
}

export async function canSpendLlmBudget(db: Db): Promise<{ allowed: boolean; spentUsd: number; capUsd: number }> {
  const dateUtc = utcDateKey(nowUtc());
  const doc = await db.collection<DailyBudgetRecord>("llm_budget_daily").findOne({ dateUtc });
  const spentUsd = doc?.estimatedUsd ?? 0;
  const capUsd = env.DAILY_LLM_BUDGET_USD;
  return {
    allowed: spentUsd < capUsd,
    spentUsd,
    capUsd,
  };
}

export async function recordLlmUsage(
  db: Db,
  tier: "cheap" | "smart",
  inputTokens: number,
  outputTokens: number,
  provider: "gemini" | "anthropic" | "openai-compatible" = "gemini"
): Promise<void> {
  const dateUtc = utcDateKey(nowUtc());
  const r = RATES[provider] ?? RATES.gemini;
  const inRate = tier === "smart" ? r.smartIn : r.cheapIn;
  const outRate = tier === "smart" ? r.smartOut : r.cheapOut;
  const cost = (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;

  const col = db.collection<DailyBudgetRecord>("llm_budget_daily");
  const updated = await col.findOneAndUpdate(
    { dateUtc },
    {
      $inc: {
        inputTokens,
        outputTokens,
        estimatedUsd: Number(cost.toFixed(6)),
        callCount: 1,
      },
      $set: { updatedAt: nowUtc() },
      $setOnInsert: { dateUtc, capReached: false },
    },
    { upsert: true, returnDocument: "after" }
  );

  if (updated && updated.estimatedUsd >= env.DAILY_LLM_BUDGET_USD && !updated.capReached) {
    await col.updateOne({ dateUtc }, { $set: { capReached: true } });
  }
}
