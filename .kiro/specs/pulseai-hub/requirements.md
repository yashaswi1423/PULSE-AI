# Requirements Document: PulseAI Hub

## Introduction

**PulseAI Hub** is an automated intelligence web platform with two primary sections—**AI** and **Startups**—that continuously discovers, normalizes, deduplicates, enriches, scores, and delivers relevant technology and startup updates with an **India-first, global-second** priority model.

This document specifies all functional and non-functional requirements in **EARS (Easy Approach to Requirements Syntax)** format. Implementation follows a seven-milestone delivery plan (M1–M7) using spec-driven development (`requirements.md` → `design.md` → `tasks.md`).

### External Services & Terms-of-Service Disclosure (Per Project Rules)
- **Anthropic API** is required for LLM enrichment (`CHEAP_MODEL`) and digest synthesis (`SMART_MODEL`), governed by a configurable daily spend cap (`DAILY_LLM_BUDGET_USD`).
- **No additional paid services** (such as paid embedding APIs, paid scraping proxies, or paid email/SMS tiers) shall be added without explicit user approval. Default implementations shall use free/self-hosted alternatives (local similarity matching, self-hosted MongoDB in Docker, Telegram Bot API, standard SMTP/free-tier email, YouTube Data API free quota, and official free APIs/RSS).
- **Terms-of-Service & `robots.txt` Compliance:** Automated scraping of X (Twitter), Instagram, and LinkedIn is strictly prohibited. Paywalled or anti-bot-restricted publications (e.g., Bloomberg, Reuters, or Indian financial publications where full-text access is paywalled) shall only be ingested via legally permitted official RSS feeds or Google News RSS headlines/links, and any source whose `robots.txt` or Terms of Service forbid automated access shall be skipped and reported to the user.

---

## Requirements

### Requirement 1: Time Neutrality, Timezone Handling & Incremental Backfill

**User Story:** As a builder checking PulseAI Hub from India or abroad, I want all timestamps to come from the real system clock, be stored consistently in UTC, display in my local timezone (defaulting to IST), and cleanly backfill the last 30 days on first run without re-fetching old items later.

#### Acceptance Criteria

1. The system shall derive all current timestamps exclusively from the host system clock and shall never hardcode a reference date in application logic.
2. The system shall persist all item timestamps (`publishedAt`, `fetchedAt`, `createdAt`, `updatedAt`) and scheduler checkpoints in UTC (ISO-8601 / MongoDB `Date`).
3. WHEN rendering timestamps in the web frontend, the frontend shall format dates and relative "time ago" labels in the viewer's browser timezone, defaulting to `Asia/Kolkata` when a viewer timezone cannot be determined or during server-side rendering.
4. WHEN a configured source runs for the first time with no prior successful checkpoint, the worker shall backfill items published within the preceding 30 days relative to the current system clock (subject to source feed depth and rate limits).
5. WHEN a configured source executes on subsequent runs after a successful checkpoint exists, the worker shall fetch and ingest only items newer than that source's last successful run timestamp (with a small configurable overlap window guarded by URL-hash caching to prevent boundary misses).

---

### Requirement 2: Region Priority & Ranking Boost

**User Story:** As an Indian builder following both local and global ecosystems, I want India updates prioritized first, Asia second, and the rest of the world third, with a quick toggle between "For India" and "Global".

#### Acceptance Criteria

1. The system shall classify countries and regions into three priority tiers:
   - **Tier 1 (India):** National India plus explicit sub-national tracking for Karnataka/Bengaluru, Telangana/Hyderabad, Tamil Nadu, and Maharashtra.
   - **Tier 2 (Asia):** China, Japan, South Korea, Singapore, and UAE.
   - **Tier 3 (Global):** All other countries and multi-national updates.
2. WHEN the user selects the **"For India"** mode in the frontend or API, the system shall boost Tier 1 (India) items and items with high `indiaRelevance` (0–3) in ranking while still surfacing high-relevance Tier 2 and Tier 3 items.
3. WHEN the user selects the **"Global"** mode in the frontend or API, the system shall rank items primarily by `relevanceScore` and recency without Tier 1 geographic boosting.

---

### Requirement 3: Dynamic Entity Registry & Discovery

**User Story:** As the platform operator, I want tracked models, labs, tools, and companies managed outside application code and automatically discovered as new players emerge each month, so I never have to edit code to keep up with the ecosystem.

#### Acceptance Criteria

1. The system shall never hardcode AI model names, product names, or company names inside application logic.
2. The system shall load tracked entities (e.g., GPT, Claude, Gemini, DeepSeek, Qwen, Kimi, Sarvam, BharatGen, Gnani, and others) from `config/entities.json`, including aliases, category/type, country/tier, and official URLs (website, GitHub, docs).
3. WHEN the LLM enriches an item, the worker shall extract all mentioned model, lab, tool, framework, and startup entity names along with any discoverable official website, GitHub repository, or documentation URLs.
4. IF an extracted entity does not match an existing entry in `config/entities.json` or the approved entities store, THEN the worker shall upsert it into a **Discovered Entities** review collection with mention count, sample item references, and candidate official URLs.
5. WHEN the user reviews a discovered entity via the API or Entities page, the system shall allow the user to **approve** (promoting it to tracked entities), **merge** it as an alias into an existing entity, or **dismiss/ignore** it.

---

### Requirement 4: Content Domain Coverage & Attribution

**User Story:** As a developer and startup founder, I want comprehensive coverage across AI and Startups—including Indian sovereign models, vibe-coding tools, policy, micro-startups, and state schemes—with direct links to both the source and official project/company pages.

#### Acceptance Criteria

1. The system shall categorize every accepted item into one of two primary sections: `ai` or `startups`.
2. In the **AI** section, the system shall track:
   - Closed-weight and open-weight model releases, versions, benchmarks, pricing changes, and deprecations globally, including Indian sovereign/Indic models (e.g., IndiaAI Mission, Sarvam, BharatGen, Gnani, Fractal, Krutrim) and Chinese labs.
   - Developer tooling relevant to vibe coding, AI IDEs, autonomous agents, MCP servers, RAG, vector databases, SDKs, frameworks, and open-source repositories.
   - AI product management topics including product launches, roadmaps, pricing, UX patterns, and case studies.
   - Policy and regulation affecting builders (e.g., IndiaAI Mission, MeitY, DPDP Act, EU AI Act, US export controls).
3. In the **Startups** section, the system shall track:
   - Launches, funding rounds, acquisitions, shutdowns, and Product Hunt / Show HN launches from all countries, including micro-startups and small businesses.
   - India startup ecosystem updates including Startup India / DPIIT announcements, Karnataka and Telangana startup schemes, accelerators, demo days, and funding news.
4. WHEN an item in the **Startups** section pertains to an AI startup, the system shall set a dedicated `isAiStartup: true` flag so AI startups can be filtered or highlighted separately.
5. The system shall store the original source URL for every item AND shall attach discovered official links (`officialUrl`, `githubUrl`, `docsUrl`) whenever they can be extracted from source metadata, page content, entity registry, or LLM enrichment.

---

### Requirement 5: Declarative Source Registry & Pluggable Fetchers

**User Story:** As the platform operator, I want to add, disable, or tune any news, API, or changelog source simply by editing `config/sources.yaml` without writing code, while ensuring polite, resilient, legally compliant fetching.

#### Acceptance Criteria

1. The system shall load all automated source definitions from `config/sources.yaml`, validating each entry with `zod` for the required fields: `name`, `type`, `url`, `tier`, `country`, `language`, `pollInterval`, and `enabled` (plus optional fetcher-specific metadata such as `region`, `topics`, `query`, or `channelId`).
2. WHEN the operator adds or updates a source in `config/sources.yaml` using an existing fetcher `type`, the worker shall pick up the source without requiring any code changes.
3. The worker shall schedule polling across configurable tiers:
   - **Hot sources:** every 5–10 minutes (configurable).
   - **Normal sources:** every 30 minutes (configurable).
   - **Slow sources:** every 6 hours (configurable).
4. WHEN fetching HTTP resources, every fetcher module shall:
   - Send a descriptive `User-Agent` header identifying PulseAI Hub.
   - Support conditional requests (`ETag` / `If-None-Match` and `Last-Modified` / `If-Modified-Since`) and treat HTTP `304 Not Modified` as a clean no-op.
   - Apply exponential backoff with jitter on transient network failures or HTTP `429` / `5xx` responses.
   - Check and respect `robots.txt` directives before fetching non-API web pages.
5. IF a source's `robots.txt` or Terms of Service disallow automated access, THEN the fetcher shall skip the source, mark its status as `skipped_tos_or_robots` in source health telemetry, and surface a clear notice to the operator.
6. IF any single source fails due to timeout, network error, HTTP error, or malformed payload, THEN the worker shall isolate the error, log structured diagnostics, update that source's health record, and continue polling all other sources uninterrupted.
7. The worker shall support pluggable fetcher modules covering:
   - Standard RSS / Atom feeds (India media, global media, newsletters/blogs via RSS only, government/policy portals).
   - Official lab blogs, release notes, API documentation changelogs, and status pages with **HTML/text changelog diffing** to detect new release entries.
   - Aggregator & developer APIs: Hacker News (including Show HN), Reddit (`r/LocalLLaMA`, `r/singularity`, `r/startups`, `r/developersIndia` via official API/RSS respecting rate limits), GitHub (releases, trending/new repos by topics `llm`, `agents`, `mcp`, `rag`), Hugging Face (new & trending models, datasets, spaces), arXiv (`cs.AI`, `cs.CL`, `cs.LG`), Product Hunt (official RSS/GraphQL API), and Papers with Code (if publicly accessible under ToS; otherwise logged and skipped).
   - Regional-language feeds: Google News RSS parameterized by language and country (`hl`, `gl`, `ceid`) and direct RSS feeds for Kannada, Telugu, Tamil, Hindi, Malayalam, Marathi, Bengali, and other Indian languages querying AI and startup topics.
   - YouTube: channel RSS feeds plus YouTube Data API v3 search for AI and startup videos, storing title, channel, link, and transcript summary when captions/transcripts are legally available.
8. The system shall NEVER implement automated scraping for X (Twitter), Instagram, or LinkedIn. Social signals shall be ingested solely via the manual **"Submit a link"** endpoint, a curated links list, or legally permitted official RSS / oEmbed endpoints.

---

### Requirement 6: Ingestion, Normalization & Deduplication Pipeline

**User Story:** As a reader, I want duplicate coverage of the same launch or funding round merged into a single clean story with all source links attached, so my feed is never cluttered and no URL is processed twice.

#### Acceptance Criteria

1. The worker shall execute scheduled polling via `node-cron` and shall also provide a runnable CLI/entrypoint compatible with an optional GitHub Actions scheduled workflow fallback.
2. WHEN a fetcher returns raw items, the pipeline shall normalize every item into a canonical record containing: `id`, `title`, `url`, `canonicalUrl`, `sourceName`, `sourceType`, `publishedAt`, `fetchedAt`, `language`, `country`, `rawText`, and `imageUrl` (nullable).
3. WHEN normalizing URLs, the pipeline shall strip tracking parameters (e.g., `utm_*`, `ref`, `fbclid`, `gclid`), normalize scheme/host/trailing slashes, and compute a deterministic URL hash (`urlHash`).
4. IF `urlHash` already exists in the processed URL cache, THEN the pipeline shall skip LLM enrichment for that URL so no URL is processed twice.
5. WHEN an incoming item matches an existing story by `canonicalUrl` OR exceeds a configurable title/text similarity threshold within a recency window, the pipeline shall merge the item into the existing story by appending the new source badge/link rather than creating a duplicate card.
6. WHEN merging duplicate stories, the pipeline shall retain the **earliest and most authoritative source** (based on configurable source authority rank, e.g., official lab/company announcement > primary aggregator/filing > secondary media) as the primary source.

---

### Requirement 7: LLM Enrichment, Translation, Budget Guardrails & Audit Trail

**User Story:** As a builder who vibe-codes websites, apps, RAG systems, and agents, I want every story scored for my exact workflow, summarized in 2 crisp English lines (even if originally in a regional language), validated strictly with `zod`, and protected by a daily LLM budget cap.

#### Acceptance Criteria

1. The worker shall perform LLM enrichment via the Anthropic API using model identifiers loaded exclusively from environment variables (`CHEAP_MODEL` for item enrichment/tagging; `SMART_MODEL` for digests and weekly synthesis).
2. WHEN enriching a normalized item, the worker shall require strict JSON output validated against a `zod` schema containing:
   - `section`: `"ai" | "startups"`
   - `category`: `"ai-model" | "open-weight-model" | "ai-tool" | "dev-tooling" | "agent" | "rag" | "mcp" | "product-management" | "policy" | "startup" | "funding" | "launch" | "other"`
   - `relevanceScore`: integer `1`–`10` scored for a builder who vibe-codes and builds websites, apps, RAG systems, and agents
   - `indiaRelevance`: integer `0`–`3`
   - `summary`: concise 2-line English summary
   - `tags`: array of normalized lowercase tags
   - `country`: ISO-2 country code (or `"GLOBAL"`)
   - `language`: ISO-639-1 language code
   - `entities`: array of extracted entities with optional `officialUrl`, `githubUrl`, `docsUrl`
   - `isAiStartup`: boolean
   - `isBreaking`: boolean (`true` for a new model release, major release, or major funding round)
   - `confidence`: number in `[0, 1]`
3. IF the LLM output fails `zod` validation, THEN the worker shall retry once with validation error feedback; IF it still fails, the worker shall record the item in an error/audit log without crashing the pipeline.
4. WHEN an item's source language is non-English (e.g., Kannada, Hindi, Telugu, Tamil, Chinese, Japanese), the enrichment pipeline shall generate the 2-line `summary` in English while preserving the original title (`title` / `originalTitle`) unchanged.
5. IF an enriched item's `relevanceScore` is below the configurable minimum publication threshold (`MIN_RELEVANCE_SCORE`), THEN the pipeline shall exclude it from the primary published feed and persist it in a dedicated **audit collection** (`audit_items`) with its score and drop reason.
6. The worker shall track cumulative daily UTC LLM token spend against `DAILY_LLM_BUDGET_USD`; WHEN the daily budget cap is reached, the worker shall pause further LLM calls until the next UTC day (logging a budget-cap warning and exposing status in `/api/stats`) while continuing non-LLM fetching or queueing.

---

### Requirement 8: Persistence, Indexing & Weekly Trend Detection

**User Story:** As a user querying filtered feeds and weekly trends, I want fast MongoDB queries and automated weekly insights on the most mentioned entities and rising topics.

#### Acceptance Criteria

1. The system shall persist stories, URL cache entries, discovered/tracked entities, audit-dropped items, source health records, daily budget ledgers, and weekly trend snapshots in MongoDB.
2. The database setup shall enforce indexes on the `items` collection for: `section`, `category`, `country`, `language`, `publishedAt`, `relevanceScore`, `tier`, `canonicalUrl` / `urlHash`, and a text index over `title`, `summary`, and `tags` for full-text search.
3. On a weekly schedule (and on demand via CLI/job), the worker shall compute and store **Trend Snapshots** identifying:
   - **Most Mentioned Entities:** Top entities by mention count over the trailing 7 days (overall and India-specific).
   - **Rising Topics:** Tags/topics showing the highest week-over-week growth rate above a minimum mention floor.

---

### Requirement 9: Breaking Alerts & Scheduled Digests

**User Story:** As a busy builder, I want instant Telegram and Email alerts when a major model drops or a major funding round breaks, plus a structured 8:00 AM IST daily briefing and Sunday weekly summary.

#### Acceptance Criteria

1. WHEN an enriched story has `isBreaking: true` AND `relevanceScore` meets or exceeds the configurable breaking alert threshold (`BREAKING_MIN_SCORE`), the worker shall immediately dispatch a notification to configured **Telegram** and **Email** channels (skipping channels whose credentials are not configured, without failing).
2. The system shall guarantee idempotent breaking alerts so merging additional sources into an already-alerted story never sends duplicate notifications.
3. Every day at `08:00 Asia/Kolkata` (IST), the worker shall compile and send a **Daily Digest** via Email and Telegram containing:
   - Top 10 **AI** items (split into **India** and **Global** groups).
   - Top 10 **Startups** items (split into **India** and **Global** groups).
4. Every Sunday morning (configurable IST schedule, default `09:00 Asia/Kolkata`), the worker shall generate a **Weekly Summary** using `SMART_MODEL` combining top stories, most mentioned entities, and rising topics, and send it via Email and Telegram.

---

### Requirement 10: Backend REST API & Real-Time SSE Stream

**User Story:** As the frontend web app (or an external client), I want a secure, validated, rate-limited TypeScript REST API with live SSE updates, source health telemetry, stats, entity review, and manual link submission.

#### Acceptance Criteria

1. The backend (`/apps/api`) shall be built with Node.js, Express, and TypeScript, applying CORS, rate limiting, `zod` input validation on query/body/params, and structured JSON logging.
2. The backend shall expose the following endpoints:
   - `GET /api/items`: Paginated list supporting filters `section`, `category`, `country`, `tier`, `language`, `sourceType`, `from`, `to`, `minScore`, `isAiStartup`, `isBreaking`, `mode` (`india` | `global`), `search` (full-text), and `sort`.
   - `GET /api/items/:id`: Detailed single story including all merged source links, official links, entities, and enrichment metadata.
   - `GET /api/entities` & `PATCH /api/entities/:id`: List tracked and discovered entities (filterable by status) and approve, merge, or dismiss discovered entities.
   - `GET /api/sources/health`: Health status of every configured source (enabled, tier, last run, last success, consecutive failures, HTTP status, skipped ToS/robots reason, items ingested).
   - `GET /api/stats`: Aggregate counts by section/tier/category, latest weekly trends (most mentioned entities & rising topics), and current daily LLM budget usage.
   - `POST /api/submissions`: Accept a user-submitted URL (e.g., from X, LinkedIn, Instagram, or the web) with optional note/section hint, validate it with `zod`, fetch permitted metadata/oEmbed if allowed, and enqueue it for enrichment.
   - `GET /api/stream`: Server-Sent Events (SSE) endpoint emitting events when new published stories or breaking stories arrive, with heartbeat keep-alives.
   - `GET /health`: Health check returning service status, MongoDB connectivity, and UTC server timestamp.
3. IF a client sends invalid parameters or exceeds the configured rate limit, THEN the API shall respond with structured HTTP `400` or `429` JSON error payloads without leaking stack traces.

---

### Requirement 11: Mobile-First Dark-Mode Frontend

**User Story:** As a daily user on desktop or mobile, I want a fast, dark-mode Next.js interface with AI and Startups tabs, a Breaking strip, rich filters, specialized views, live update banners, source health monitoring, and entity review.

#### Acceptance Criteria

1. The frontend (`/apps/web`) shall be built with Next.js (App Router) and Tailwind CSS using a mobile-first responsive layout with dark mode enabled by default.
2. The main layout shall display:
   - A prominent **"Breaking"** strip at the top showing recent breaking items.
   - Primary section tabs for **AI** and **Startups**.
   - A prominent **"For India" / "Global"** toggle.
3. The feed shall provide interactive filters for country, language, category, source type, date range, minimum score, AI-startup toggle (in Startups), and full-text search.
4. Each story card shall render:
   - Story title (preserving original title for non-English articles).
   - 2-line English summary.
   - Source badges (indicating primary and merged secondary sources).
   - **"Read source"** link (opening original source URL safely in a new tab) and **"Official site"** (plus GitHub/Docs links when present).
   - Country flag, language badge, relevance score badge, clickable tags, relative "time ago" (in viewer timezone, default `Asia/Kolkata`), and a Save/Bookmark action.
5. The frontend shall provide dedicated views for:
   - **Today**
   - **This week**
   - **Trending** (most mentioned entities & rising topics)
   - **Models timeline** (chronological feed of all new model releases, both closed and open-weight)
   - **Startup launches / funding feed**
   - **Saved items** (persisted client-side bookmarks)
6. WHILE the user is viewing a feed, WHEN the SSE `/api/stream` delivers newly published items, the frontend shall display a non-disruptive **"N new updates"** banner that prepends the new items when clicked.
7. The frontend shall include a **Sources Health** page displaying every configured source's live status, polling tier, last run, failure count, and any skipped-ToS/robots notices.
8. The frontend shall include an **Entities** page showing tracked entities and a **Discovered Entities** review panel where the user can approve, merge, or dismiss newly discovered names.
9. The frontend shall include a **"Submit a link"** control enabling manual submission of social or web links into the curation pipeline.

---

### Requirement 12: Non-Functional, Packaging, Testing & Documentation

**User Story:** As an engineer deploying and maintaining PulseAI Hub, I want clean monorepo separation, one-command Docker startup, thorough environment documentation, automated tests for critical logic, and a clear deployment guide.

#### Acceptance Criteria

1. The repository shall organize code into `/apps/web`, `/apps/api`, `/apps/worker`, `/packages/shared`, and `/config`.
2. The repository shall include Dockerfiles and a `docker-compose.yml` launching four services: `web`, `api`, `worker`, and `mongo`.
3. The repository shall include a `.env.example` file documenting every required and optional environment variable (including `CHEAP_MODEL`, `SMART_MODEL`, `DAILY_LLM_BUDGET_USD`, `MIN_RELEVANCE_SCORE`, `BREAKING_MIN_SCORE`, `DEFAULT_TIMEZONE`, MongoDB URI, Anthropic key, Telegram/Email credentials, and optional API tokens).
4. The project shall include automated tests covering:
   - Item normalization and URL canonicalization.
   - Deduplication (URL hash + title/similarity merging and primary-source authority selection).
   - `zod` validation of LLM enrichment JSON responses and `config/sources.yaml` / `config/entities.json`.
   - Date/timezone logic (UTC storage, `Asia/Kolkata` formatting, 30-day first-run backfill window, incremental checkpoint filtering, and zero hardcoded dates).
5. The repository shall include a comprehensive `README.md` documenting local setup, Docker usage, adding a new source via `config/sources.yaml`, running tests, and production deployment (Vercel for `apps/web` + Render or Railway for `apps/api` and `apps/worker`).
6. Implementation shall proceed incrementally across Milestones **M1 through M7**, keeping tasks small and verifiable, with explicit run-and-verify instructions provided after each milestone.
