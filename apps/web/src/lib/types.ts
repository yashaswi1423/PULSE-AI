export interface StorySourceLink {
  name: string;
  type: string;
  url: string;
  canonicalUrl: string;
  authority: number;
  publishedAt: string;
  fetchedAt: string;
}

export interface StoryItem {
  id: string;
  title: string;
  url: string;
  canonicalUrl: string;
  sourceName: string;
  sourceType: string;
  sources: StorySourceLink[];
  publishedAt: string;
  fetchedAt: string;
  language: string;
  country: string;
  regionTags: string[];
  tier: 1 | 2 | 3;
  imageUrl: string | null;
  section: "ai" | "startups";
  category: string;
  relevanceScore: number;
  indiaRelevance: number;
  summary: string;
  tags: string[];
  entities: Array<{
    name: string;
    type: string;
    officialUrl?: string | null;
    githubUrl?: string | null;
    docsUrl?: string | null;
  }>;
  officialLinks: {
    officialUrl: string | null;
    githubUrl: string | null;
    docsUrl: string | null;
  };
  pricingSummary?: string | null;
  eventInfo?: {
    city?: string | null;
    venue?: string | null;
    eventDate?: string | null;
    ticketPricing?: string | null;
    registrationUrl?: string | null;
  } | null;
  matchedWatchlist?: string[];
  isAiStartup: boolean;
  isBreaking: boolean;
  confidence: number;
  rankScore?: number;
}

export interface ItemsResponse {
  items: StoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  mode: "india" | "global";
  utcNow: string;
}

export interface StatsResponse {
  counts: {
    totalItems: number;
    aiCount: number;
    startupsCount: number;
    aiStartupsCount: number;
    indiaCount: number;
    breakingCount: number;
    last24hCount: number;
    auditDroppedCount: number;
    discoveredEntitiesCount: number;
  };
  trends: {
    weekStartUtc?: string;
    mostMentionedEntities: Array<{ name: string; count: number; officialUrl: string | null }>;
    indiaTopEntities: Array<{ name: string; count: number; officialUrl: string | null }>;
    risingTopics: Array<{ tag: string; currentCount: number; previousCount: number; growthPct: number }>;
  };
  llmBudget: {
    dateUtc: string;
    spentUsd: number;
    capUsd: number;
    callCount: number;
    capReached: boolean;
  };
  llmProvider?: {
    provider: string;
    cheapModel: string;
    smartModel: string;
  };
  worker?: WorkerStatusResponse;
  utcNow: string;
}

export interface WatchlistItem {
  id: string;
  keyword: string;
  section: "ai" | "startups" | null;
  createdAt: string;
}

export interface WorkerStatusResponse {
  online: boolean;
  status: "idle" | "polling" | "offline";
  currentTier: string | null;
  lastHeartbeatAt: string | null;
  lastSyncAt: string | null;
  lastSyncTier: string | null;
  startedAt: string | null;
  schedules: Record<string, string>;
  pendingSyncCount: number;
  utcNow: string;
}

export interface SourceHealthItem {
  sourceName: string;
  type: string;
  url: string;
  tier: 1 | 2 | 3;
  country: string;
  language: string;
  pollInterval: "hot" | "normal" | "slow";
  enabled: boolean;
  notes: string | null;
  status: "healthy" | "degraded" | "failing" | "skipped_tos_or_robots" | "never_run";
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  consecutiveFailures: number;
  totalItemsIngested: number;
  lastError: string | null;
  lastHttpStatus: number | null;
  skippedReason: string | null;
}

export interface SourcesHealthResponse {
  summary: {
    total: number;
    enabled: number;
    healthy: number;
    degradedOrFailing: number;
    skippedTosOrRobots: number;
  };
  sources: SourceHealthItem[];
  utcNow: string;
}

export interface EntityItem {
  slug: string;
  name: string;
  aliases: string[];
  type: string;
  country: string;
  tier: 1 | 2 | 3;
  officialUrl: string | null;
  githubUrl: string | null;
  docsUrl: string | null;
  status: "tracked" | "discovered" | "dismissed";
  mentionCount: number;
  lastSeenAt: string;
  sampleItemIds: string[];
  mergedIntoSlug: string | null;
}

export interface EntitiesResponse {
  entities: EntityItem[];
  counts: {
    tracked: number;
    discovered: number;
    dismissed: number;
  };
}

export interface DirectoryEntry {
  id: string;
  name: string;
  category: string;
  tagline: string;
  website: string;
  docsUrl: string | null;
  githubUrl: string | null;
  pricingModel: "free" | "open-source" | "freemium" | "paid" | "api-usage";
  pricingDetails: string;
  country: string;
  tags: string[];
  featured: boolean;
}

export interface DirectoryResponse {
  total: number;
  categoryCounts: Record<string, number>;
  items: DirectoryEntry[];
}

export interface BengaluruEntry {
  id: string;
  name: string;
  type: "techtalk" | "meetup" | "hackathon" | "demo-day" | "conference" | "funding-program" | "startup-hub";
  organizer: string;
  area: string;
  schedule: string;
  description: string;
  website: string;
  pricingType: "free" | "paid" | "freemium" | "grant";
  pricingDetails: string;
  tags: string[];
}

export interface BengaluruResponse {
  events: BengaluruEntry[];
  liveStories: StoryItem[];
  counts: {
    eventsTotal: number;
    freeEvents: number;
    liveBengaluruStories: number;
    fundingStories: number;
  };
  utcNow: string;
}

export type RoleCategory = "tech" | "non-tech";
export type RoleTrack =
  | "ai-ml"
  | "fullstack"
  | "frontend"
  | "qa-testing"
  | "mobile"
  | "data-analytics"
  | "core-hardware"
  | "marketing-social"
  | "sales-bd"
  | "design-creative"
  | "operations-pm"
  | "hr-finance-legal"
  | "other";

export interface LiveStartupJob {
  id: string;
  companyId: string;
  companyName: string;
  companySummary: string;
  companyDomain: "ai" | "healthcare-ai" | "devtools" | "fintech" | "saas" | "consumer" | "enterprise";
  companyStage: string;
  companyArea: string;
  companyWebsite: string;
  companyCareersUrl: string;
  ats: "greenhouse" | "lever" | "ashby";
  atsSourceLabel: string;
  title: string;
  location: string;
  isBengaluru: boolean;
  isRemote: boolean;
  department: string | null;
  employmentType: "internship" | "fresher-fulltime" | "experienced";
  roleCategory: RoleCategory;
  roleTrack: RoleTrack;
  applyUrl: string;
  packageLabel: string;
  listedCompensation: string | null;
  typicalCompanyRange: string;
  compensationSource: "listed" | "estimated_band";
  minStipendK: number;
  minCtcLpa: number;
  snippet: string;
  postedAt: string | null;
  freshnessDays: number | null;
  tags: string[];
  matchScore: number;
  matchedSkills: string[];
  whyYouFit: string;
}

export interface LiveStartupJobDetail extends LiveStartupJob {
  fullDescription: string;
}

export interface StartupAtsBoard {
  id: string;
  name: string;
  ats: "greenhouse" | "lever" | "ashby";
  slug: string;
  domain: "ai" | "healthcare-ai" | "devtools" | "fintech" | "saas" | "consumer" | "enterprise";
  stage: string;
  area: string;
  summary: string;
  website: string;
  careersUrl: string;
  typicalInternshipStipend: string;
  minStipendK: number;
  typicalFresherCtcLpa: string;
  minCtcLpa: number;
  tags: string[];
}

export interface JobDiscoveryPortal {
  id: string;
  name: string;
  description: string;
  url: string;
  bestFor: string;
}

export interface JobsResponse {
  jobs: LiveStartupJob[];
  startups: StartupAtsBoard[];
  discoveryPortals: JobDiscoveryPortal[];
  counts: {
    totalLiveJobs: number;
    filteredJobs: number;
    techRoles: number;
    nonTechRoles: number;
    bengaluruRoles: number;
    listedPayRoles: number;
    internships: number;
    fresherRoles: number;
    highMatch: number;
    boardsChecked: number;
    boardsWithOpenings: number;
  };
  thresholds: {
    minStipendK: number;
    minCtcLpa: number;
  };
  fetchedAt: string;
  utcNow: string;
}

export interface ParsedResumeResponse {
  detectedCategory: "tech" | "non-tech" | "hybrid";
  suggestedTracks: RoleTrack[];
  extractedSkills: string[];
  experienceSummary: string;
  projectsSummary: string;
  wordCount: number;
  statelessPrivacyNote: string;
}

export interface TailorApplicationResponse {
  mode: "gemini" | "template";
  companyBrief: string;
  coverLetter: string;
  coldEmailSubject: string;
  coldEmailBody: string;
  resumeTips: string[];
  generatedAt: string;
}
