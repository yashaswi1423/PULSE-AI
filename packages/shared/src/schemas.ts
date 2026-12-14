import { z } from "zod";

export const SourceTypeSchema = z.enum([
  "rss",
  "changelog-diff",
  "hackernews",
  "reddit",
  "github",
  "huggingface",
  "arxiv",
  "producthunt",
  "paperswithcode",
  "google-news-rss",
  "youtube",
  "manual",
]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const PollIntervalSchema = z.enum(["hot", "normal", "slow"]);
export type PollInterval = z.infer<typeof PollIntervalSchema>;

export const SectionSchema = z.enum(["ai", "startups"]);
export type Section = z.infer<typeof SectionSchema>;

export const CategorySchema = z.enum([
  "ai-model",
  "open-weight-model",
  "ai-tool",
  "ai-website",
  "ai-design",
  "dev-tooling",
  "agent",
  "rag",
  "mcp",
  "product-management",
  "policy",
  "startup",
  "funding",
  "launch",
  "event",
  "other",
]);
export type Category = z.infer<typeof CategorySchema>;

export const RegionTierSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type RegionTier = z.infer<typeof RegionTierSchema>;

export const EntityTypeSchema = z.enum([
  "lab",
  "model-family",
  "model",
  "dev-tool",
  "framework",
  "platform",
  "startup",
  "company",
  "initiative",
  "policy",
  "other",
]);
export type EntityType = z.infer<typeof EntityTypeSchema>;

export const SourceConfigSchema = z.object({
  name: z.string().min(1),
  type: SourceTypeSchema,
  url: z.string().url(),
  tier: RegionTierSchema,
  country: z.string().min(2).max(12),
  language: z.string().min(2).max(10),
  pollInterval: PollIntervalSchema,
  enabled: z.boolean(),
  authority: z.number().int().min(1).max(100).optional().default(70),
  sectionHint: SectionSchema.optional(),
  regionTags: z.array(z.string()).optional().default([]),
  topics: z.array(z.string()).optional(),
  query: z.string().optional(),
  notes: z.string().optional(),
});
export type SourceConfig = z.infer<typeof SourceConfigSchema>;

export const SourcesFileSchema = z.object({
  sources: z.array(SourceConfigSchema).min(1),
});
export type SourcesFile = z.infer<typeof SourcesFileSchema>;

const OptionalHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
    message: "URL must use http or https protocol",
  })
  .nullable()
  .optional()
  .catch(null);

export const EntityConfigSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  type: EntityTypeSchema.default("other"),
  country: z.string().min(2).max(12).default("GLOBAL"),
  tier: RegionTierSchema.default(3),
  officialUrl: OptionalHttpUrlSchema,
  githubUrl: OptionalHttpUrlSchema,
  docsUrl: OptionalHttpUrlSchema,
});
export type EntityConfig = z.infer<typeof EntityConfigSchema>;

export const EntitiesFileSchema = z.object({
  version: z.number().int().positive().default(1),
  entities: z.array(EntityConfigSchema),
});
export type EntitiesFile = z.infer<typeof EntitiesFileSchema>;

export const ExtractedEntitySchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: EntityTypeSchema.catch("other"),
  officialUrl: OptionalHttpUrlSchema,
  githubUrl: OptionalHttpUrlSchema,
  docsUrl: OptionalHttpUrlSchema,
});
export type ExtractedEntity = z.infer<typeof ExtractedEntitySchema>;

export const EventInfoSchema = z
  .object({
    city: z.string().trim().max(80).nullable().optional(),
    venue: z.string().trim().max(160).nullable().optional(),
    eventDate: z.string().trim().max(80).nullable().optional(),
    ticketPricing: z.string().trim().max(120).nullable().optional(),
    registrationUrl: OptionalHttpUrlSchema,
  })
  .nullable()
  .optional();
export type EventInfo = z.infer<typeof EventInfoSchema>;

export const EnrichmentResultSchema = z.object({
  section: SectionSchema,
  category: CategorySchema,
  relevanceScore: z.number().int().min(1).max(10),
  indiaRelevance: z.number().int().min(0).max(3),
  summary: z.string().trim().min(10).max(600),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  country: z.string().trim().min(2).max(12).default("GLOBAL"),
  language: z.string().trim().min(2).max(10).default("en"),
  entities: z.array(ExtractedEntitySchema).max(15).default([]),
  pricingSummary: z.string().trim().max(140).nullable().optional().default(null),
  eventInfo: EventInfoSchema.default(null),
  isAiStartup: z.boolean().default(false),
  isBreaking: z.boolean().default(false),
  confidence: z.number().min(0).max(1).default(0.8),
});
export type EnrichmentResult = z.infer<typeof EnrichmentResultSchema>;

export const NormalizedItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1),
  url: z.string().url(),
  canonicalUrl: z.string().url(),
  urlHash: z.string().min(16),
  sourceName: z.string().min(1),
  sourceType: SourceTypeSchema,
  sourceAuthority: z.number().int().min(1).max(100).default(70),
  publishedAt: z.date(),
  fetchedAt: z.date(),
  language: z.string().min(2).max(10),
  country: z.string().min(2).max(12),
  tier: RegionTierSchema,
  regionTags: z.array(z.string()).default([]),
  rawText: z.string().default(""),
  imageUrl: z.string().url().nullable().default(null),
  sectionHint: SectionSchema.optional(),
});
export type NormalizedItem = z.infer<typeof NormalizedItemSchema>;

export interface StorySourceLink {
  name: string;
  type: SourceType;
  url: string;
  canonicalUrl: string;
  authority: number;
  publishedAt: Date;
  fetchedAt: Date;
}

export interface StoryDocument {
  id: string;
  title: string;
  url: string;
  canonicalUrl: string;
  urlHash: string;
  sourceName: string;
  sourceType: SourceType;
  sources: StorySourceLink[];
  publishedAt: Date;
  fetchedAt: Date;
  language: string;
  country: string;
  regionTags: string[];
  tier: RegionTier;
  rawText: string;
  imageUrl: string | null;
  section: Section;
  category: Category;
  relevanceScore: number;
  indiaRelevance: number;
  summary: string;
  tags: string[];
  entities: ExtractedEntity[];
  officialLinks: {
    officialUrl: string | null;
    githubUrl: string | null;
    docsUrl: string | null;
  };
  pricingSummary?: string | null;
  eventInfo?: EventInfo | null;
  matchedWatchlist?: string[];
  isAiStartup: boolean;
  isBreaking: boolean;
  breakingAlertSentAt: Date | null;
  confidence: number;
  titleTokens: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface EntityDocument {
  slug: string;
  name: string;
  aliases: string[];
  type: EntityType;
  country: string;
  tier: RegionTier;
  officialUrl: string | null;
  githubUrl: string | null;
  docsUrl: string | null;
  status: "tracked" | "discovered" | "dismissed";
  mentionCount: number;
  lastSeenAt: Date;
  sampleItemIds: string[];
  mergedIntoSlug: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceHealthDocument {
  sourceName: string;
  type: SourceType;
  url: string;
  tier: RegionTier;
  country: string;
  language: string;
  pollInterval: PollInterval;
  enabled: boolean;
  status: "healthy" | "degraded" | "failing" | "skipped_tos_or_robots" | "never_run";
  etag: string | null;
  lastModified: string | null;
  lastRunAt: Date | null;
  lastSuccessAt: Date | null;
  consecutiveFailures: number;
  totalItemsIngested: number;
  lastError: string | null;
  lastHttpStatus: number | null;
  skippedReason: string | null;
  updatedAt: Date;
}

export const ItemsQuerySchema = z.object({
  section: SectionSchema.optional(),
  category: CategorySchema.optional(),
  country: z.string().trim().min(2).max(12).optional(),
  tier: z.coerce.number().int().min(1).max(3).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  sourceType: SourceTypeSchema.optional(),
  from: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  to: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  minScore: z.coerce.number().int().min(1).max(10).optional(),
  isAiStartup: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  isBreaking: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  watchlistOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  mode: z.enum(["india", "global"]).default("india"),
  view: z.enum(["all", "today", "week", "models", "launches"]).default("all"),
  search: z.string().trim().max(200).optional(),
  sort: z.enum(["ranked", "latest", "score"]).default("ranked"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
export type ItemsQuery = z.infer<typeof ItemsQuerySchema>;

export const SubmissionBodySchema = z.object({
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith("http://") || u.startsWith("https://"), {
      message: "Only http(s) URLs are allowed",
    }),
  title: z.string().trim().max(300).optional(),
  note: z.string().trim().max(1000).optional(),
  sectionHint: SectionSchema.optional(),
});
export type SubmissionBody = z.infer<typeof SubmissionBodySchema>;

export const EntityReviewBodySchema = z.object({
  action: z.enum(["approve", "dismiss", "merge"]),
  targetSlug: z.string().trim().min(1).optional(),
  officialUrl: OptionalHttpUrlSchema,
  githubUrl: OptionalHttpUrlSchema,
  docsUrl: OptionalHttpUrlSchema,
});
export type EntityReviewBody = z.infer<typeof EntityReviewBodySchema>;

export const WatchlistBodySchema = z.object({
  keyword: z.string().trim().min(2).max(80),
  section: SectionSchema.optional(),
});
export type WatchlistBody = z.infer<typeof WatchlistBodySchema>;

export interface WatchlistDocument {
  id: string;
  keyword: string;
  section: Section | null;
  createdAt: Date;
}
