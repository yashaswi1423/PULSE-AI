# Technical Design Document: PulseAI Hub

## 1. Architecture Overview

PulseAI Hub is a TypeScript monorepo consisting of three runtime services (`web`, `api`, `worker`), one shared domain package (`@pulseai/shared`), declarative configuration files (`/config`), and MongoDB for persistence.

```mermaid
flowchart LR
  subgraph Config["Declarative Config (/config)"]
    SY["sources.yaml"]
    EJ["entities.json"]
  end

  subgraph Worker["Worker Service (/apps/worker)"]
    SCH["Tiered Scheduler (node-cron / CLI)"]
    FETCH["Pluggable Fetchers\n(RSS, Changelog Diff, HN, Reddit,\nGitHub, HF, arXiv, PH, YouTube, GNews)"]
    NORM["Normalizer & URL Canonicalizer"]
    DEDUPE["URL Hash Cache +\nTitle/Jaccard-TFIDF Dedupe"]
    LLM["Anthropic Enrichment\n(CHEAP_MODEL + zod + Budget Cap)"]
    ALERT["Breaking Notifier\n(Telegram + SMTP Email)"]
    DIGEST["Daily 08:00 IST Digest &\nSunday Weekly Trends (SMART_MODEL)"]
  end

  subgraph DB["MongoDB"]
    ITEMS[("items")]
    AUDIT[("audit_items")]
    CACHE[("url_cache")]
    ENT[("entities & discovered_entities")]
    HEALTH[("source_health")]
    TRENDS[("trends")]
    BUDGET[("llm_budget_daily")]
    SNAP[("changelog_snapshots")]
  end

  subgraph API["Backend API (/apps/api)"]
    REST["Express REST Endpoints\n(/items, /entities, /sources/health,\n/stats, /submissions, /health)"]
    SSE["SSE Stream (/api/stream)\nMongo Change Stream / Poll Fallback"]
  end

  subgraph Web["Frontend (/apps/web)"]
    NEXT["Next.js App Router + Tailwind\n(Dark Mode, Mobile-First)"]
  end

  SY --> SCH
  EJ --> LLM
  SCH --> FETCH --> NORM --> DEDUPE --> LLM
  LLM --> ITEMS
  LLM --> AUDIT
  LLM --> ENT
  LLM --> BUDGET
  LLM --> ALERT
  DEDUPE --> CACHE
  FETCH --> HEALTH
  FETCH --> SNAP
  ITEMS --> DIGEST --> ALERT
  ITEMS --> TRENDS
  DB --> REST
  ITEMS --> SSE
  REST --> NEXT
  SSE --> NEXT
```

---

## 2. Time Neutrality, Region Priority & Ranking

### 2.1 Time Neutrality
- All server timestamps call `new Date()` (system clock) and persist as MongoDB `Date` (UTC).
- No date literals are used anywhere in runtime business logic.
- **First-run backfill:** When a source has `lastSuccessAt === null`, `computeFetchSince(now, lastSuccessAt, backfillDays = 30)` returns `now - 30 days` in UTC.
- **Incremental runs:** When `lastSuccessAt` exists, `computeFetchSince` returns `lastSuccessAt - overlapMinutes` (default 5 min), relying on `url_cache` to skip already-processed items without losing boundary items.
- **Display:** Frontend formats timestamps using `Intl.DateTimeFormat` with viewer browser timezone, falling back to `Asia/Kolkata` (SSR / missing timezone).

### 2.2 Region Tiers & Ranking Formula
- **Tier 1 (`tier = 1`):** `IN` (India) + state/hub tags (`karnataka`, `bengaluru`, `telangana`, `hyderabad`, `tamil-nadu`, `maharashtra`).
- **Tier 2 (`tier = 2`):** `CN`, `JP`, `KR`, `SG`, `AE`.
- **Tier 3 (`tier = 3`):** All other countries / `GLOBAL`.
- **Ranking Score:**
  - **Global mode:** `relevanceScore * 10 + recencyBonus` (where `recencyBonus` decays over 72h).
  - **For India mode:** `relevanceScore * 10 + (tier === 1 ? 25 : tier === 2 ? 8 : 0) + indiaRelevance * 12 + recencyBonus`.

---

## 3. Data Model (MongoDB Collections & Indexes)

### 3.1 `items` (Published Stories)
```ts
interface StoryItem {
  _id: ObjectId;
  id: string;                     // deterministic slug/UUID
  title: string;                  // original title preserved (even non-English)
  url: string;                    // primary source URL
  canonicalUrl: string;           // normalized URL without tracking params
  urlHash: string;                // SHA-256 of canonicalUrl (unique index)
  sourceName: string;             // primary source name
  sourceType: SourceType;
  sources: Array<{
    name: string;
    type: SourceType;
    url: string;
    canonicalUrl: string;
    authority: number;            // higher = more authoritative (official lab > aggregator > media)
    publishedAt: Date;
    fetchedAt: Date;
  }>;
  publishedAt: Date;              // UTC
  fetchedAt: Date;                // UTC
  language: string;               // ISO-639-1 (e.g., en, kn, hi, te, ta, ml, mr, bn)
  country: string;                // ISO-2 (e.g., IN, US, CN, GLOBAL)
  regionTags: string[];           // e.g., ["karnataka", "bengaluru"]
  tier: 1 | 2 | 3;
  rawText: string;
  imageUrl: string | null;
  // LLM enrichment fields (zod validated)
  section: "ai" | "startups";
  category: Category;
  relevanceScore: number;         // 1-10
  indiaRelevance: number;         // 0-3
  summary: string;                // 2-line English summary
  tags: string[];
  entities: Array<{
    name: string;
    type: EntityType;
    officialUrl?: string | null;
    githubUrl?: string | null;
    docsUrl?: string | null;
  }>;
  officialLinks: {
    officialUrl?: string | null;
    githubUrl?: string | null;
    docsUrl?: string | null;
  };
  isAiStartup: boolean;
  isBreaking: boolean;
  breakingAlertSentAt?: Date | null;
  confidence: number;             // 0-1
  titleTokens: string[];          // normalized tokens for fast similarity dedupe
  createdAt: Date;
  updatedAt: Date;
}
```
**Indexes on `items`:**
- `{ urlHash: 1 }` (unique)
- `{ canonicalUrl: 1 }`
- `{ section: 1, publishedAt: -1 }`
- `{ category: 1, publishedAt: -1 }`
- `{ country: 1, publishedAt: -1 }`
- `{ tier: 1, publishedAt: -1 }`
- `{ language: 1, publishedAt: -1 }`
- `{ relevanceScore: -1, publishedAt: -1 }`
- `{ isBreaking: 1, publishedAt: -1 }`
- `{ isAiStartup: 1, publishedAt: -1 }`
- Text index: `{ title: "text", summary: "text", tags: "text", "entities.name": "text" }`

### 3.2 Supporting Collections
- **`url_cache`**: `{ urlHash (unique), canonicalUrl, firstSeenAt, status: "published" | "dropped" | "merged" | "error", storyId? }`
- **`audit_items`**: Stores items dropped below `MIN_RELEVANCE_SCORE` or failing enrichment, with `{ urlHash, title, url, sourceName, relevanceScore, dropReason, enrichmentPayload, createdAt }`.
- **`entities`**: Tracked + discovered entities: `{ slug (unique), name, aliases[], type, country, tier, officialUrl, githubUrl, docsUrl, status: "tracked" | "discovered" | "dismissed", mentionCount, lastSeenAt, sampleItemIds[], mergedIntoSlug? }`.
- **`source_health`**: Per-source telemetry: `{ sourceName (unique), type, url, tier, country, language, pollInterval, enabled, status: "healthy" | "degraded" | "failing" | "skipped_tos_or_robots" | "never_run", etag?, lastModified?, lastRunAt?, lastSuccessAt?, consecutiveFailures, totalItemsIngested, lastError?, lastHttpStatus?, skippedReason? }`.
- **`changelog_snapshots`**: `{ sourceName (unique), url, contentHash, entries: string[], updatedAt }` for lab changelog diffing.
- **`llm_budget_daily`**: `{ dateUtc (unique, YYYY-MM-DD), inputTokens, outputTokens, estimatedUsd, callCount, capReached }`.
- **`trends`**: `{ weekStartUtc (unique), computedAt, mostMentionedEntities[], indiaTopEntities[], risingTopics[] }`.
- **`submissions`**: `{ url, canonicalUrl, note?, sectionHint?, status: "pending" | "processed" | "rejected", submittedAt, storyId? }`.

---

## 4. Pipeline & Pluggable Fetcher Design

### 4.1 `SourceFetcher` Contract
Every fetcher implements:
```ts
interface SourceFetcher {
  readonly supportedTypes: SourceType[];
  fetch(source: SourceConfig, context: FetchContext): Promise<FetchResult>;
}
```
Where `FetchContext` provides `since: Date`, `etag?: string`, `lastModified?: string`, `httpClient` (enforcing `User-Agent`, `robots.txt` check, conditional headers, timeout, and exponential backoff), and `snapshotStore` (for changelog diffing).

### 4.2 Supported Fetcher Modules
1. **`rss` / `google-news-rss`:** `rss-parser` over conditional HTTP fetch. Handles standard RSS/Atom, Indian media, global media, newsletters, and multi-language Google News RSS queries.
2. **`changelog-diff`:** Fetches official lab release/changelog pages (after `robots.txt` check), extracts dated headings/list items via `cheerio`, diffs against `changelog_snapshots`, and emits only newly added release entries.
3. **`hackernews`:** Official Firebase/Algolia HN API (top/new/Show HN stories with points filter).
4. **`reddit`:** Official public JSON/RSS feeds (`.rss` / OAuth if configured) with descriptive `User-Agent` and conservative pacing.
5. **`github`:** GitHub REST API (public or `GITHUB_TOKEN`) searching releases and newly created/trending repos by topics (`llm`, `agents`, `mcp`, `rag`).
6. **`huggingface`:** Hugging Face Hub public API (`/api/models`, `/api/datasets`, `/api/spaces` sorted by `lastModified` / `likes`).
7. **`arxiv`:** Official arXiv Atom API querying `cat:cs.AI OR cat:cs.CL OR cat:cs.LG`.
8. **`producthunt`:** Official Product Hunt RSS (`/feed`) and optional GraphQL API v2 when `PRODUCTHUNT_TOKEN` is set.
9. **`paperswithcode`:** Checks public API availability respecting ToS; gracefully skips and marks health if endpoint is deprecated/blocked.
10. **`youtube`:** Official YouTube channel RSS (`/feeds/videos.xml?channel_id=...`) + optional YouTube Data API v3 search (`YOUTUBE_API_KEY`) with caption/description summary extraction.

### 4.3 Deduplication Strategy (Zero Paid Embedding API)
1. **Exact URL check:** Canonicalize URL (strip `utm_*`, `ref`, `fbclid`, `gclid`, hash fragments, trailing slash; lowercase host), compute SHA-256 `urlHash`, check `url_cache`.
2. **Story Similarity Check:** Query recent items (last 72h) and compute combined **Jaccard token overlap + character trigram cosine similarity** on normalized titles. If similarity ≥ `0.62`, merge into existing story:
   - Append source record to `sources[]`.
   - Recalculate primary source: prefer higher `authority`, breaking ties by earliest `publishedAt`.
   - Merge any newly discovered `officialLinks` and `entities`.

### 4.4 Anthropic Enrichment & Budget Guardrail
- Uses `@anthropic-ai/sdk` with `process.env.CHEAP_MODEL` for per-item enrichment and `process.env.SMART_MODEL` for digests.
- Before each API call, check `llm_budget_daily` for today's UTC date against `DAILY_LLM_BUDGET_USD`. If exceeded, abort LLM call cleanly and log warning.
- System prompt instructs strict JSON output matching `EnrichmentSchema` (`zod`), instructs English 2-line summary even for non-English input while preserving original title, and passes known tracked entity names from `config/entities.json` so the LLM normalizes names and flags new discoveries.
- Fallback heuristic enricher is also available in dev/offline test mode when `ANTHROPIC_API_KEY` is unset (clearly marked `confidence: 0.3` and only when `ALLOW_HEURISTIC_FALLBACK=true` in `.env`) so local demos work immediately even before inserting an API key!

---

## 5. Backend REST API & SSE Design (`/apps/api`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /health` | Liveness + MongoDB status + UTC server clock |
| `GET /api/items` | Filtered, ranked, paginated feed (`section`, `category`, `country`, `tier`, `language`, `sourceType`, `from`, `to`, `minScore`, `isAiStartup`, `isBreaking`, `mode`, `search`, `view`, `page`, `limit`) |
| `GET /api/items/:id` | Single story with full merged `sources[]`, `officialLinks`, `entities[]` |
| `GET /api/entities` | List tracked + discovered + dismissed entities (`status`, `search`) |
| `PATCH /api/entities/:slug` | Review action: `approve`, `merge` (into target slug), or `dismiss`, plus optional URL edits |
| `GET /api/sources/health` | Per-source polling telemetry, failure counts, and ToS/robots skip reasons |
| `GET /api/stats` | Counts by section/tier/category, latest weekly trends, daily LLM budget usage |
| `POST /api/submissions` | Submit a social/web link manually (validated via `zod`; stores in `submissions` and triggers metadata/oEmbed ingestion if permitted) |
| `GET /api/stream` | SSE stream pushing `new_items` and `breaking_item` events with 25s heartbeats |

Security middleware: `helmet`, `cors` (configurable origin), `express-rate-limit` (standard + stricter limiter on `POST /api/submissions`), `pino-http` structured logging, and centralized `zod` error formatter.

---

## 6. Frontend UI Design (`/apps/web`)

- **Framework:** Next.js 15 (App Router) + React 19 + Tailwind CSS v3/v4, dark mode default (`bg-slate-950`, `text-slate-100`, subtle indigo/cyan/amber accents).
- **Navigation Shell:**
  - Top **Breaking Strip** (amber/red accent ticker of recent breaking items).
  - Header with brand logo, **AI / Startups** primary tabs, **For India / Global** segmented toggle, **Submit a link** button, and quick links to **Sources Health** and **Entities**.
  - Secondary **View Switcher**: `Today`, `This week`, `Trending`, `Models timeline`, `Launches & Funding`, `Saved`.
- **Filter Drawer / Bar:** Mobile collapsible filter bar with full-text search, category pills, country selector, language selector, source type, date range, min relevance score slider, and "AI Startups only" toggle (when on Startups tab).
- **Live SSE Banner:** Connects to `${NEXT_PUBLIC_API_URL}/api/stream`. When new items arrive, increments an unseen counter and displays a floating `"N new updates — Click to load"` pill without shifting scroll position.
- **Story Card:** Displays original title, 2-line English summary, primary + merged source badges, `"Read source"` and `"Official site"` / `"GitHub"` / `"Docs"` buttons, country flag + tier badge, language pill, relevance score indicator (`1–10`), AI Startup badge (when applicable), tags, viewer-timezone relative time (`Asia/Kolkata` default), and Save bookmark toggle (persisted in `localStorage`).

---

## 7. Daily Digest, Weekly Summary & Breaking Alerts

- **Breaking Alerts:** Triggered inline after enrichment when `isBreaking && relevanceScore >= BREAKING_MIN_SCORE && !breakingAlertSentAt`. Atomically sets `breakingAlertSentAt` in MongoDB before dispatch to guarantee idempotency.
- **Daily Digest (`0 8 * * *` in `Asia/Kolkata`):** Queries top 10 AI (5 India + 5 Global or separate India/Global lists up to 10) and top 10 Startups (India & Global separated) from the last 24h; formats clean Markdown/HTML digest (optionally polished by `SMART_MODEL`) and dispatches via Telegram Bot API + SMTP Email (`nodemailer`).
- **Weekly Summary (`0 9 * * 0` in `Asia/Kolkata`):** Runs weekly trend aggregator (`mostMentionedEntities` + `risingTopics`), synthesizes an executive summary via `SMART_MODEL`, and dispatches via Telegram + Email.

---

## 8. Deployment & Verification Architecture

- **Local Development:** `docker-compose.yml` brings up `mongo` (port 27017), `api` (port 4000), `worker` (background scheduler), and `web` (port 3000).
- **Production:**
  - `apps/web` → **Vercel** (set `NEXT_PUBLIC_API_URL`).
  - `apps/api` & `apps/worker` → **Render** or **Railway** (Dockerfiles provided per service) + MongoDB Atlas (M0 free tier).
  - Optional fallback polling → `.github/workflows/poll-fallback.yml` running `pnpm --filter @pulseai/worker run poll:once`.
