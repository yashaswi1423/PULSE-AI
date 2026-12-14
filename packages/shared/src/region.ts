import type { RegionTier } from "./schemas.js";
import { nowUtc } from "./date.js";

const TIER_1_COUNTRIES = new Set(["IN"]);
const TIER_2_COUNTRIES = new Set(["CN", "JP", "KR", "SG", "AE"]);

export function classifyTier(countryCode: string): RegionTier {
  const code = countryCode.trim().toUpperCase();
  if (TIER_1_COUNTRIES.has(code)) return 1;
  if (TIER_2_COUNTRIES.has(code)) return 2;
  return 3;
}

const INDIA_HUB_PATTERNS: Array<{ tag: string; regex: RegExp }> = [
  { tag: "india", regex: /\b(india|indian|bharat|meity|dpiit|indiaai|dpdp)\b/i },
  { tag: "karnataka", regex: /\b(karnataka|k-tech|elevate karnataka)\b/i },
  { tag: "bengaluru", regex: /\b(bengaluru|bangalore|blr)\b/i },
  { tag: "telangana", regex: /\b(telangana|t-hub|we hub)\b/i },
  { tag: "hyderabad", regex: /\b(hyderabad|cyberabad)\b/i },
  { tag: "tamil-nadu", regex: /\b(tamil nadu|chennai|startuptn)\b/i },
  { tag: "maharashtra", regex: /\b(maharashtra|mumbai|pune)\b/i },
];

export function detectIndiaRegionTags(text: string): string[] {
  const tags = new Set<string>();
  for (const { tag, regex } of INDIA_HUB_PATTERNS) {
    if (regex.test(text)) {
      tags.add(tag);
    }
  }
  if (tags.size > 0) {
    tags.add("india");
  }
  return Array.from(tags);
}

export function computeRankingScore(params: {
  relevanceScore: number;
  tier: RegionTier;
  indiaRelevance: number;
  publishedAt: Date;
  mode: "india" | "global";
  now?: Date;
}): number {
  const now = params.now ?? nowUtc();
  const ageHours = Math.max(0, (now.getTime() - params.publishedAt.getTime()) / 3_600_000);
  const recencyBonus = Math.max(0, 36 - ageHours * 0.5); // decays smoothly over 72h

  const base = params.relevanceScore * 10 + recencyBonus;
  if (params.mode === "global") {
    return Number(base.toFixed(2));
  }

  const tierBoost = params.tier === 1 ? 26 : params.tier === 2 ? 8 : 0;
  const indiaBoost = params.indiaRelevance * 12;
  return Number((base + tierBoost + indiaBoost).toFixed(2));
}

export function countryToFlag(countryCode: string): string {
  const code = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "🌐";
  const first = 0x1f1e6 + (code.charCodeAt(0) - 65);
  const second = 0x1f1e6 + (code.charCodeAt(1) - 65);
  return String.fromCodePoint(first, second);
}
