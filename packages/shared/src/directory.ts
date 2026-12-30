import { z } from "zod";

export const DirectoryCategorySchema = z.enum([
  "ai-model",
  "open-weight-model",
  "coding-ide",
  "vibe-coding-web",
  "ai-design",
  "image-video-audio",
  "agents-mcp-rag",
  "research-search",
  "india-ai",
]);
export type DirectoryCategory = z.infer<typeof DirectoryCategorySchema>;

export const PricingTierSchema = z.enum(["free", "open-source", "freemium", "paid", "api-usage"]);
export type PricingTier = z.infer<typeof PricingTierSchema>;

export const DirectoryEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: DirectoryCategorySchema,
  tagline: z.string().min(5),
  website: z.string().url(),
  docsUrl: z.string().url().nullable().optional().default(null),
  githubUrl: z.string().url().nullable().optional().default(null),
  pricingModel: PricingTierSchema,
  pricingDetails: z.string().min(2),
  country: z.string().min(2).max(12).default("GLOBAL"),
  tags: z.array(z.string()).default([]),
  featured: z.boolean().optional().default(false),
});
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;

export const AiDirectoryFileSchema = z.object({
  version: z.number().int().positive().default(1),
  items: z.array(DirectoryEntrySchema),
});

export const BengaluruEventTypeSchema = z.enum([
  "techtalk",
  "meetup",
  "hackathon",
  "demo-day",
  "conference",
  "funding-program",
  "startup-hub",
]);
export type BengaluruEventType = z.infer<typeof BengaluruEventTypeSchema>;

export const BengaluruEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: BengaluruEventTypeSchema,
  organizer: z.string().min(1),
  area: z.string().min(1),
  schedule: z.string().min(2),
  description: z.string().min(5),
  website: z.string().url(),
  pricingType: z.enum(["free", "paid", "freemium", "grant"]),
  pricingDetails: z.string().min(2),
  tags: z.array(z.string()).default([]),
});
export type BengaluruEntry = z.infer<typeof BengaluruEntrySchema>;

export const BengaluruEventsFileSchema = z.object({
  version: z.number().int().positive().default(1),
  items: z.array(BengaluruEntrySchema),
});

export const StartupAtsBoardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  ats: z.enum(["greenhouse", "lever", "ashby"]),
  slug: z.string().min(1),
  domain: z.enum(["ai", "healthcare-ai", "devtools", "fintech", "saas", "consumer", "enterprise"]),
  stage: z.string().min(2),
  area: z.string().min(2),
  summary: z.string().min(10),
  website: z.string().url(),
  careersUrl: z.string().url(),
  typicalInternshipStipend: z.string().min(2),
  minStipendK: z.number().nonnegative(),
  typicalFresherCtcLpa: z.string().min(2),
  minCtcLpa: z.number().nonnegative(),
  tags: z.array(z.string()).default([]),
});
export type StartupAtsBoard = z.infer<typeof StartupAtsBoardSchema>;

export const JobDiscoveryPortalSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(5),
  url: z.string().url(),
  bestFor: z.string().min(3),
});
export type JobDiscoveryPortal = z.infer<typeof JobDiscoveryPortalSchema>;

export const StartupJobsConfigFileSchema = z.object({
  version: z.number().int().positive().default(1),
  startups: z.array(StartupAtsBoardSchema),
  discoveryPortals: z.array(JobDiscoveryPortalSchema).default([]),
});
export type StartupJobsConfigFile = z.infer<typeof StartupJobsConfigFileSchema>;
