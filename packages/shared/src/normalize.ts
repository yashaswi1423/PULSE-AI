import {
  NormalizedItemSchema,
  type NormalizedItem,
  type SourceConfig,
} from "./schemas.js";
import { canonicalizeUrl, hashUrl } from "./url.js";
import { nowUtc, toUtcDate } from "./date.js";
import { classifyTier, detectIndiaRegionTags } from "./region.js";

export interface RawFetchedItem {
  title: string;
  url: string;
  publishedAt?: string | number | Date | null;
  rawText?: string | null;
  imageUrl?: string | null;
  language?: string | null;
  country?: string | null;
}

export function stripHtml(input: string): string {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeRawItem(
  raw: RawFetchedItem,
  source: Pick<
    SourceConfig,
    "name" | "type" | "country" | "language" | "tier" | "authority" | "regionTags" | "sectionHint"
  >,
  now: Date = nowUtc()
): NormalizedItem {
  const canonicalUrl = canonicalizeUrl(raw.url);
  const urlHash = hashUrl(canonicalUrl);
  const title = stripHtml(raw.title).slice(0, 400);
  const rawText = stripHtml(raw.rawText ?? "").slice(0, 6000);
  const publishedAt = toUtcDate(raw.publishedAt, now);

  const country = (raw.country ?? source.country ?? "GLOBAL").toUpperCase();
  const language = (raw.language ?? source.language ?? "en").toLowerCase();
  const detectedRegions = detectIndiaRegionTags(`${title} ${rawText}`);
  const regionTags = Array.from(new Set([...(source.regionTags ?? []), ...detectedRegions]));
  const tier = regionTags.includes("india") ? 1 : classifyTier(country);

  let imageUrl: string | null = null;
  if (raw.imageUrl) {
    try {
      const parsed = new URL(raw.imageUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        imageUrl = parsed.toString();
      }
    } catch {
      imageUrl = null;
    }
  }

  return NormalizedItemSchema.parse({
    id: urlHash.slice(0, 16),
    title,
    url: raw.url.trim(),
    canonicalUrl,
    urlHash,
    sourceName: source.name,
    sourceType: source.type,
    sourceAuthority: source.authority ?? 70,
    publishedAt,
    fetchedAt: new Date(now.getTime()),
    language,
    country,
    tier,
    regionTags,
    rawText,
    imageUrl,
    sectionHint: source.sectionHint,
  });
}
