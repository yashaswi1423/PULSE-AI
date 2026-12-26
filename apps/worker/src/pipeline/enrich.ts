import type { Db } from "mongodb";
import {
  EnrichmentResultSchema,
  type EnrichmentResult,
  type EntityConfig,
  type NormalizedItem,
  extractCandidateOfficialUrls,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { canSpendLlmBudget, recordLlmUsage } from "./budget.js";
import { callLlm, resolveActiveLlmProvider } from "./llm-client.js";

function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first >= 0 && last > first) {
    return text.slice(first, last + 1);
  }
  return text.trim();
}

function buildEnrichmentSystemPrompt(trackedEntities: EntityConfig[]): string {
  const entityNames = trackedEntities.map((e) => e.name).slice(0, 60).join(", ");
  return [
    "You are the intelligence classifier for PulseAI Hub.",
    "Return ONLY valid JSON matching the exact schema below—no markdown fences, no commentary.",
    "",
    "Scoring persona: relevanceScore (1-10) is scored for someone who vibe-codes and builds websites, apps, RAG systems, and AI agents, with India-first and global-second perspective.",
    "indiaRelevance (0-3): 0 = no India angle, 1 = relevant to Indian builders, 2 = India ecosystem/market impact, 3 = directly Indian startup/lab/policy/state scheme.",
    "summary: exactly 2 concise lines in English (even if the input is in Kannada, Telugu, Tamil, Hindi, Malayalam, Marathi, Bengali, Chinese, etc.). Never alter or translate the original title outside summary.",
    "isAiStartup: true ONLY when section is 'startups' (or launch/funding) and the startup is primarily an AI startup.",
    "isBreaking: true ONLY for a major new model release, major platform/IDE release, major policy enactment, or major funding round.",
    "pricingSummary: concise pricing info if mentioned or inferable (e.g., 'Free / Open-source', 'Freemium — Pro $20/mo', 'Free RSVP', '₹499 ticket', 'API from $0.50/1M tokens'), or null.",
    "eventInfo: if this is a tech talk, meetup, hackathon, conference, or demo day, extract { city, venue, eventDate, ticketPricing, registrationUrl }; otherwise null.",
    `Known tracked entities (normalize names to these when matched, and also extract ANY newly encountered model/tool/lab/startup names): ${entityNames}`,
    "",
    "JSON schema:",
    JSON.stringify({
      section: "ai | startups",
      category:
        "ai-model | open-weight-model | ai-tool | ai-website | ai-design | dev-tooling | agent | rag | mcp | product-management | policy | startup | funding | launch | event | other",
      relevanceScore: 7,
      indiaRelevance: 2,
      summary: "Two concise English sentences summarizing what happened and why builders care.",
      tags: ["lowercase-tag"],
      country: "IN | US | CN | SG | GLOBAL",
      language: "en | kn | hi | te | ta | ml | mr | bn",
      entities: [
        {
          name: "Entity Name",
          type: "lab | model-family | model | dev-tool | framework | platform | startup | company | initiative | policy | other",
          officialUrl: "https://example.com or null",
          githubUrl: "https://github.com/org/repo or null",
          docsUrl: "https://docs.example.com or null",
        },
      ],
      pricingSummary: "Freemium — Free tier / Pro $20/mo (or null)",
      eventInfo: null,
      isAiStartup: false,
      isBreaking: false,
      confidence: 0.9,
    }),
  ].join("\n");
}

/**
 * Config-driven local heuristic fallback used ONLY when ANTHROPIC_API_KEY is unset
 * and ALLOW_HEURISTIC_FALLBACK=true (e.g., local development or budget cap hit).
 * Matches entities dynamically from config/entities.json without hardcoding names.
 */
export function heuristicEnrich(
  item: NormalizedItem,
  trackedEntities: EntityConfig[]
): EnrichmentResult {
  const haystack = `${item.title} ${item.rawText}`.toLowerCase();
  const matchedEntities: EnrichmentResult["entities"] = [];

  for (const entity of trackedEntities) {
    const terms = [entity.name, ...entity.aliases].map((t) => t.toLowerCase());
    if (terms.some((term) => term.length >= 2 && haystack.includes(term))) {
      matchedEntities.push({
        name: entity.name,
        type: entity.type,
        officialUrl: entity.officialUrl ?? null,
        githubUrl: entity.githubUrl ?? null,
        docsUrl: entity.docsUrl ?? null,
      });
    }
  }

  const candidateLinks = extractCandidateOfficialUrls(item.rawText, item.url);
  if (matchedEntities.length > 0) {
    matchedEntities[0].officialUrl = matchedEntities[0].officialUrl ?? candidateLinks.officialUrl;
    matchedEntities[0].githubUrl = matchedEntities[0].githubUrl ?? candidateLinks.githubUrl;
    matchedEntities[0].docsUrl = matchedEntities[0].docsUrl ?? candidateLinks.docsUrl;
  }

  // Dynamic entity extraction (no hardcoded names) for emerging projects, models, and startups
  const existingNames = new Set(matchedEntities.map((e) => e.name.toLowerCase()));
  const addDiscovered = (
    rawName: string,
    type: EnrichmentResult["entities"][number]["type"],
    links?: { officialUrl?: string | null; githubUrl?: string | null; docsUrl?: string | null }
  ) => {
    const cleaned = rawName.replace(/^["'“‘(\[]+|["'”’)\],.:;!?]+$/g, "").trim();
    if (cleaned.length < 3 || cleaned.length > 48) return;
    if (/^(the|this|that|new|how|why|what|show|ask|top|india|bengaluru|bangalore|ai|startup|startups|google|microsoft|apple)$/i.test(cleaned)) {
      return;
    }
    if (existingNames.has(cleaned.toLowerCase())) return;
    existingNames.add(cleaned.toLowerCase());
    matchedEntities.push({
      name: cleaned,
      type,
      officialUrl: links?.officialUrl ?? candidateLinks.officialUrl ?? null,
      githubUrl: links?.githubUrl ?? candidateLinks.githubUrl ?? null,
      docsUrl: links?.docsUrl ?? candidateLinks.docsUrl ?? null,
    });
  };

  // Pattern 1: Show HN: ProductName – ...
  const showHnMatch = item.title.match(/^Show HN:\s*([A-Za-z0-9][A-Za-z0-9._ -]{1,36}?)\s*(?:[-–—:|(]|$)/);
  if (showHnMatch?.[1]) {
    addDiscovered(showHnMatch[1], "dev-tool", { officialUrl: item.url });
  }

  // Pattern 2: Hugging Face Model: org/model-name
  const hfMatch = item.title.match(/^Hugging Face Model:\s*([A-Za-z0-9_-]+)\/([A-Za-z0-9._-]+)/);
  if (hfMatch?.[1]) {
    addDiscovered(hfMatch[1], "lab", { officialUrl: `https://huggingface.co/${hfMatch[1]}` });
  }

  // Pattern 3: GitHub: org/repo
  const ghMatch = item.title.match(/^GitHub:\s*([A-Za-z0-9_-]+)\/([A-Za-z0-9._-]+)/);
  if (ghMatch?.[2]) {
    addDiscovered(ghMatch[2], "dev-tool", { githubUrl: `https://github.com/${ghMatch[1]}/${ghMatch[2]}` });
  }

  // Pattern 4: Startup funding/launch headlines ("<StartupName> raises $...", "<StartupName> bags ₹...")
  const fundingMatch = item.title.match(
    /^([A-Z][A-Za-z0-9.&-]*(?:\s+[A-Z][A-Za-z0-9.&-]*){0,2})\s+(?:raises|bags|secures|closes|lands|launches|unveils)\b/
  );
  if (fundingMatch?.[1]) {
    addDiscovered(fundingMatch[1], "startup");
  }

  const hasStartupSignals = /\b(funding|seed|series [a-e]|raises|raised|acquired|acquisition|shutdown|startup|launch|product hunt|show hn|dpiit|accelerator|demo day)\b/i.test(
    haystack
  );
  const hasAiSignals = /\b(llm|model|agent|mcp|rag|vector|benchmark|open-weight|open weight|inference|fine-tun|ai ide|coding|transformer|diffusion|multimodal|ai)\b/i.test(
    haystack
  );

  const section: "ai" | "startups" =
    item.sectionHint ?? (hasStartupSignals && !/\b(open-weight|benchmark|mcp|rag)\b/i.test(haystack) ? "startups" : "ai");

  let category: EnrichmentResult["category"] = "other";
  if (/\b(meetup|tech talk|techtalk|hackathon|demo day|summit|conference|workshop|pitch night)\b/i.test(haystack))
    category = "event";
  else if (/\b(open-weight|open weight|hugging face|weights released)\b/i.test(haystack)) category = "open-weight-model";
  else if (/\b(new model|model release|benchmark|pricing|deprecat)\b/i.test(haystack)) category = "ai-model";
  else if (/\b(ui design|ux design|figma|framer|canva|wireframe|logo generator|image gen|video gen|design tool)\b/i.test(haystack))
    category = "ai-design";
  else if (/\b(mcp|model context protocol)\b/i.test(haystack)) category = "mcp";
  else if (/\b(rag|vector db|retrieval)\b/i.test(haystack)) category = "rag";
  else if (/\b(agent|agentic|workflow)\b/i.test(haystack)) category = "agent";
  else if (/\b(ide|sdk|framework|repo|github|cli|vibe cod)\b/i.test(haystack)) category = "dev-tooling";
  else if (/\b(policy|regulation|dpdp|eu ai act|export control|meity|indiaai|dpiit)\b/i.test(haystack)) category = "policy";
  else if (/\b(raises|raised|funding|series [a-e]|seed round|pre-seed|valuation)\b/i.test(haystack)) category = "funding";
  else if (/\b(launch|show hn|product hunt)\b/i.test(haystack)) category = "launch";
  else if (section === "startups") category = "startup";
  else if (/\b(ai website|web app|ai app)\b/i.test(haystack)) category = "ai-website";
  else if (hasAiSignals) category = "ai-tool";

  // Extract concise pricing summary ONLY when actual subscription/API/ticket pricing terms appear (never funding rounds)
  let pricingSummary: string | null = null;
  const priceMatch = `${item.title} ${item.rawText}`.match(
    /(?:₹\s?\d[\d,]*(?:\s?(?:\/mo|ticket|pass|early bird))|\$\s?\d+(?:\.\d+)?(?:\s?(?:\/mo|\/month|\/1m|\/user|per month|per 1m)))/i
  );
  if (category === "open-weight-model" || /\b(open[- ]source|apache 2\.0|mit license)\b/i.test(haystack)) {
    pricingSummary = "Open-Source / Free weights";
  } else if (category === "event" && /\bfree\b/i.test(haystack)) {
    pricingSummary = "Free entry (RSVP)";
  } else if (priceMatch && category !== "funding") {
    pricingSummary = `Pricing: ${priceMatch[0]}`;
  } else if (/\bfreemium\b|\bfree tier\b/i.test(haystack)) {
    pricingSummary = "Freemium / Free tier";
  }

  const eventInfo =
    category === "event"
      ? {
          city: item.regionTags.includes("bengaluru")
            ? "Bengaluru"
            : item.regionTags.includes("hyderabad")
              ? "Hyderabad"
              : item.country === "IN"
                ? "India"
                : null,
          venue: null,
          eventDate: null,
          ticketPricing: pricingSummary ?? "Check event link",
          registrationUrl: candidateLinks.officialUrl ?? item.url,
        }
      : null;

  const indiaRelevance = item.tier === 1 || item.regionTags.includes("india") ? 3 : item.tier === 2 ? 1 : 0;
  let relevanceScore = 5;
  if (["ai-model", "open-weight-model", "dev-tooling", "agent", "mcp", "rag"].includes(category)) relevanceScore += 2;
  if (matchedEntities.length > 0) relevanceScore += 1;
  if (indiaRelevance >= 2) relevanceScore += 1;
  relevanceScore = Math.min(10, Math.max(1, relevanceScore));

  const isBreaking =
    (category === "ai-model" || category === "open-weight-model" || category === "funding") &&
    /\b(announcing|introducing|launches|releases|raises \$\d+m|raises ₹|major)\b/i.test(haystack) &&
    relevanceScore >= 8;

  const cleanSnippet = item.rawText.replace(/\s+/g, " ").trim().slice(0, 220);
  const summary =
    cleanSnippet.length >= 25
      ? `${cleanSnippet}${cleanSnippet.endsWith(".") ? "" : "."} Tracked via ${item.sourceName} for builders.`
      : `${item.title}. Reported via ${item.sourceName} and indexed for PulseAI Hub readers.`;

  const tags = Array.from(
    new Set(
      [
        category,
        section,
        ...item.regionTags.slice(0, 2),
        ...matchedEntities.slice(0, 3).map((e) => e.name.toLowerCase().replace(/\s+/g, "-")),
      ].filter(Boolean)
    )
  ).slice(0, 8);

  return EnrichmentResultSchema.parse({
    section,
    category,
    relevanceScore,
    indiaRelevance,
    summary,
    tags,
    country: item.country,
    language: item.language,
    entities: matchedEntities.slice(0, 10),
    pricingSummary,
    eventInfo,
    isAiStartup: section === "startups" && hasAiSignals,
    isBreaking,
    confidence: 0.45,
  });
}

export async function enrichNormalizedItem(
  db: Db,
  item: NormalizedItem,
  trackedEntities: EntityConfig[]
): Promise<{
  result: EnrichmentResult | null;
  mode: "gemini" | "anthropic" | "openai-compatible" | "heuristic" | "budget_capped" | "error";
  error?: string;
}> {
  const provider = resolveActiveLlmProvider();
  if (provider === "none") {
    if (env.ALLOW_HEURISTIC_FALLBACK) {
      return { result: heuristicEnrich(item, trackedEntities), mode: "heuristic" };
    }
    return { result: null, mode: "error", error: "No LLM API key configured and heuristic fallback disabled" };
  }

  const budget = await canSpendLlmBudget(db);
  if (!budget.allowed) {
    logger.warn({ spentUsd: budget.spentUsd, capUsd: budget.capUsd }, "Daily LLM budget cap reached; pausing LLM calls");
    if (env.ALLOW_HEURISTIC_FALLBACK) {
      return { result: heuristicEnrich(item, trackedEntities), mode: "budget_capped" };
    }
    return { result: null, mode: "budget_capped", error: "Daily LLM budget cap reached" };
  }

  const systemPrompt = buildEnrichmentSystemPrompt(trackedEntities);
  const userContent = JSON.stringify({
    title: item.title,
    url: item.url,
    sourceName: item.sourceName,
    sourceType: item.sourceType,
    country: item.country,
    language: item.language,
    regionTags: item.regionTags,
    sectionHint: item.sectionHint ?? null,
    text: item.rawText.slice(0, 3500),
  });

  let validationFeedback = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await callLlm({
        tier: "cheap",
        systemPrompt,
        userPrompt: validationFeedback
          ? `${userContent}\n\nPrevious JSON failed schema validation with error: ${validationFeedback}. Return strictly valid JSON.`
          : userContent,
        jsonMode: true,
        maxTokens: 700,
        temperature: 0.1,
      });

      if (!response) break;

      await recordLlmUsage(
        db,
        "cheap",
        response.inputTokens,
        response.outputTokens,
        response.provider
      );

      const rawJson = extractJsonObject(response.text);
      const parsed = JSON.parse(rawJson);
      const validated = EnrichmentResultSchema.safeParse(parsed);

      if (validated.success) {
        return { result: validated.data, mode: response.provider };
      }

      validationFeedback = validated.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
      logger.warn({ itemId: item.id, provider: response.provider, attempt, validationFeedback }, "LLM enrichment JSON failed zod validation; retrying");
    } catch (err) {
      validationFeedback = err instanceof Error ? err.message : String(err);
      logger.warn({ itemId: item.id, provider, attempt, err: validationFeedback }, "LLM enrichment error");
      if ((err as Error & { nonRetryable?: boolean })?.nonRetryable) {
        break;
      }
    }
  }

  // Graceful fallback to heuristic if LLM temporarily rate-limited so live pipeline never drops stories
  if (env.ALLOW_HEURISTIC_FALLBACK) {
    return { result: heuristicEnrich(item, trackedEntities), mode: "heuristic" };
  }
  return { result: null, mode: "error", error: validationFeedback || "Enrichment failed after retry" };
}
