import type { Db } from "mongodb";
import {
  countryToFlag,
  formatInTimezone,
  nowUtc,
  type StoryDocument,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { canSpendLlmBudget, recordLlmUsage } from "../pipeline/budget.js";
import { callLlm, resolveActiveLlmProvider } from "../pipeline/llm-client.js";
import { sendEmailMessage, sendTelegramMessage } from "../notifiers/index.js";
import { computeWeeklyTrends } from "./trends.js";

async function synthesizeWithSmartModel(db: Db, prompt: string): Promise<string | null> {
  if (resolveActiveLlmProvider() === "none") return null;
  const budget = await canSpendLlmBudget(db);
  if (!budget.allowed) return null;

  try {
    const res = await callLlm({
      tier: "smart",
      userPrompt: prompt,
      maxTokens: 900,
      temperature: 0.2,
    });
    if (!res) return null;
    await recordLlmUsage(db, "smart", res.inputTokens, res.outputTokens, res.provider);
    return res.text || null;
  } catch (err) {
    logger.warn({ err }, "SMART_MODEL synthesis failed; falling back to structured digest");
    return null;
  }
}

function formatListHtml(items: StoryDocument[]): string {
  if (items.length === 0) return "<p style='color:#94a3b8;'>No major items in this window.</p>";
  return `<ol style="padding-left:18px;margin:8px 0;">${items
    .map(
      (i) =>
        `<li style="margin-bottom:10px;">
          <strong>${countryToFlag(i.country)} <a href="${i.url}" style="color:#38bdf8;text-decoration:none;">${i.title}</a></strong>
          <span style="color:#94a3b8;font-size:12px;"> (${i.sourceName} • ${i.relevanceScore}/10)</span><br/>
          <span style="color:#cbd5e1;font-size:13px;">${i.summary}</span>
        </li>`
    )
    .join("")}</ol>`;
}

export async function runDailyDigest(db: Db): Promise<void> {
  const now = nowUtc();
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const col = db.collection<StoryDocument>("items");

  const [aiIndia, aiGlobal, startupIndia, startupGlobal] = await Promise.all([
    col
      .find({ section: "ai", publishedAt: { $gte: since }, $or: [{ tier: 1 }, { indiaRelevance: { $gte: 2 } }] })
      .sort({ relevanceScore: -1, publishedAt: -1 })
      .limit(10)
      .toArray(),
    col
      .find({ section: "ai", publishedAt: { $gte: since }, tier: { $ne: 1 } })
      .sort({ relevanceScore: -1, publishedAt: -1 })
      .limit(10)
      .toArray(),
    col
      .find({ section: "startups", publishedAt: { $gte: since }, $or: [{ tier: 1 }, { indiaRelevance: { $gte: 2 } }] })
      .sort({ relevanceScore: -1, publishedAt: -1 })
      .limit(10)
      .toArray(),
    col
      .find({ section: "startups", publishedAt: { $gte: since }, tier: { $ne: 1 } })
      .sort({ relevanceScore: -1, publishedAt: -1 })
      .limit(10)
      .toArray(),
  ]);

  const dateLabel = formatInTimezone(now, env.DIGEST_TIMEZONE);
  const intro =
    (await synthesizeWithSmartModel(
      db,
      `Write a sharp 3-bullet morning executive brief (India-first, builder-focused) for PulseAI Hub based on these top headlines:\nAI India: ${aiIndia.map((i) => i.title).join(" | ")}\nAI Global: ${aiGlobal.map((i) => i.title).join(" | ")}\nStartups India: ${startupIndia.map((i) => i.title).join(" | ")}\nStartups Global: ${startupGlobal.map((i) => i.title).join(" | ")}`
    )) ?? "Your daily India-first AI & Startups intelligence briefing.";

  const emailHtml = `
    <div style="font-family:system-ui,sans-serif;background:#090d16;color:#f1f5f9;padding:24px;border-radius:12px;">
      <h1 style="margin:0 0 6px;color:#fff;">PulseAI Hub • Daily Morning Brief</h1>
      <p style="color:#94a3b8;margin:0 0 16px;">${dateLabel} IST</p>
      <div style="background:#111827;padding:14px;border-radius:8px;margin-bottom:20px;white-space:pre-line;color:#e2e8f0;">${intro}</div>
      <h2 style="color:#38bdf8;">🤖 Top AI — India</h2>${formatListHtml(aiIndia)}
      <h2 style="color:#38bdf8;">🌍 Top AI — Global</h2>${formatListHtml(aiGlobal)}
      <h2 style="color:#34d399;">🚀 Top Startups — India</h2>${formatListHtml(startupIndia)}
      <h2 style="color:#34d399;">🌎 Top Startups — Global</h2>${formatListHtml(startupGlobal)}
    </div>
  `;

  const telegramText = [
    `<b>☀️ PulseAI Hub Daily Brief (${dateLabel} IST)</b>`,
    intro,
    `<b>🤖 AI — India (${aiIndia.length})</b>\n${aiIndia.slice(0, 5).map((i, idx) => `${idx + 1}. <a href="${i.url}">${i.title}</a>`).join("\n") || "None"}`,
    `<b>🌍 AI — Global (${aiGlobal.length})</b>\n${aiGlobal.slice(0, 5).map((i, idx) => `${idx + 1}. <a href="${i.url}">${i.title}</a>`).join("\n") || "None"}`,
    `<b>🚀 Startups — India (${startupIndia.length})</b>\n${startupIndia.slice(0, 5).map((i, idx) => `${idx + 1}. <a href="${i.url}">${i.title}</a>`).join("\n") || "None"}`,
    `<b>🌎 Startups — Global (${startupGlobal.length})</b>\n${startupGlobal.slice(0, 5).map((i, idx) => `${idx + 1}. <a href="${i.url}">${i.title}</a>`).join("\n") || "None"}`,
  ].join("\n\n");

  await Promise.allSettled([
    sendTelegramMessage(telegramText),
    sendEmailMessage(`PulseAI Hub Daily Brief — ${dateLabel} IST`, emailHtml, telegramText),
  ]);
  logger.info(
    { aiIndia: aiIndia.length, aiGlobal: aiGlobal.length, startupIndia: startupIndia.length, startupGlobal: startupGlobal.length },
    "Daily digest dispatched"
  );
}

export async function runWeeklySummary(db: Db): Promise<void> {
  const now = nowUtc();
  const trends = await computeWeeklyTrends(db, now);
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const topStories = await db
    .collection<StoryDocument>("items")
    .find({ publishedAt: { $gte: since } })
    .sort({ relevanceScore: -1, publishedAt: -1 })
    .limit(15)
    .toArray();

  const dateLabel = formatInTimezone(now, env.DIGEST_TIMEZONE);
  const narrative =
    (await synthesizeWithSmartModel(
      db,
      `Write a concise Sunday weekly intelligence summary for builders on PulseAI Hub (India-first, global-second). Cover top entities (${trends.mostMentionedEntities.slice(0, 8).map((e) => `${e.name}(${e.count})`).join(", ")}), rising topics (${trends.risingTopics.slice(0, 8).map((t) => `${t.tag}(+${t.growthPct}%)`).join(", ")}), and top stories: ${topStories.map((s) => s.title).join(" | ")}.`
    )) ?? "Weekly entity momentum, rising builder topics, and top India + Global stories.";

  const emailHtml = `
    <div style="font-family:system-ui,sans-serif;background:#090d16;color:#f1f5f9;padding:24px;border-radius:12px;">
      <h1 style="margin:0 0 6px;color:#fff;">PulseAI Hub • Sunday Weekly Intelligence</h1>
      <p style="color:#94a3b8;margin:0 0 16px;">${dateLabel} IST</p>
      <div style="background:#111827;padding:14px;border-radius:8px;margin-bottom:20px;white-space:pre-line;color:#e2e8f0;">${narrative}</div>
      <h2 style="color:#a78bfa;">🔥 Most Mentioned Entities</h2>
      <p>${trends.mostMentionedEntities.slice(0, 10).map((e) => `${e.name} (${e.count})`).join(" • ") || "None yet"}</p>
      <h2 style="color:#f59e0b;">📈 Rising Topics</h2>
      <p>${trends.risingTopics.slice(0, 10).map((t) => `#${t.tag} (+${t.growthPct}%)`).join(" • ") || "None yet"}</p>
      <h2 style="color:#38bdf8;">🏆 Top Stories This Week</h2>
      ${formatListHtml(topStories.slice(0, 10))}
    </div>
  `;

  const telegramText = [
    `<b>📊 PulseAI Hub Weekly Summary (${dateLabel} IST)</b>`,
    narrative,
    `<b>🔥 Top Entities:</b> ${trends.mostMentionedEntities.slice(0, 8).map((e) => `${e.name} (${e.count})`).join(", ") || "N/A"}`,
    `<b>📈 Rising Topics:</b> ${trends.risingTopics.slice(0, 8).map((t) => `#${t.tag}`).join(", ") || "N/A"}`,
  ].join("\n\n");

  await Promise.allSettled([
    sendTelegramMessage(telegramText),
    sendEmailMessage(`PulseAI Hub Weekly Summary — ${dateLabel} IST`, emailHtml, telegramText),
  ]);
  logger.info("Weekly summary dispatched");
}
