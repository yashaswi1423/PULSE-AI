# Implementation Plan & Tasks: PulseAI Hub

This plan organizes implementation into seven incremental milestones (**M1–M7**) aligned with `.kiro/specs/pulseai-hub/requirements.md` and `.kiro/specs/pulseai-hub/design.md`.

---

## Milestone 1 (M1): Monorepo, Docker, Mongo, Schema, Config Loader & 5 RSS Sources
- [x] **1.1** Initialize `pnpm` monorepo root (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.env.example`).
- [x] **1.2** Create declarative configs: `config/sources.yaml` (starting with core RSS sources and extensible schema) and `config/entities.json` (initial labs, models, Indian sovereign initiatives, tools).
- [x] **1.3** Build `/packages/shared`: `zod` schemas (config, normalized item, LLM enrichment, API query/body), UTC/timezone & 30-day backfill date utilities, URL canonicalization + SHA-256 hashing, region tier classifier, and YAML/JSON config loaders.
- [x] **1.4** Create MongoDB connection manager and index initializer (`items`, `url_cache`, `audit_items`, `entities`, `source_health`, `changelog_snapshots`, `llm_budget_daily`, `trends`, `submissions`).
- [x] **1.5** Implement polite HTTP client (descriptive `User-Agent`, `ETag`/`If-Modified-Since`, exponential backoff, `robots.txt` checker) and base `rss` fetcher module.
- [x] **1.6** Add Dockerfiles (`apps/api`, `apps/worker`, `apps/web`) and `docker-compose.yml` (`web`, `api`, `worker`, `mongo`).

## Milestone 2 (M2): Deduplication, Enrichment & Scoring
- [x] **2.1** Implement URL-hash caching (`url_cache`) so no URL is ever processed twice.
- [x] **2.2** Implement title/trigram similarity deduplicator and story merger preserving earliest & most authoritative primary source plus all secondary source links.
- [x] **2.3** Implement Anthropic enrichment pipeline using `CHEAP_MODEL` env var, strict `zod` JSON validation (with single retry on schema error), non-English summary translation (keeping original title), and daily UTC budget cap (`DAILY_LLM_BUDGET_USD`).
- [x] **2.4** Implement relevance threshold filtering (`MIN_RELEVANCE_SCORE`) writing dropped items to `audit_items`, plus dynamic entity extraction & upsert into `entities` (`status: "discovered"`).

## Milestone 3 (M3): Backend API & Two-Tab Dark-Mode Frontend
- [x] **3.1** Build `/apps/api` Express TypeScript app with `helmet`, `cors`, `express-rate-limit`, `pino` logging, `zod` validation middleware, and `/health`.
- [x] **3.2** Implement REST routes: `GET /api/items`, `GET /api/items/:id`, `GET /api/entities`, `PATCH /api/entities/:slug`, `GET /api/sources/health`, `GET /api/stats`, `POST /api/submissions`.
- [x] **3.3** Build `/apps/web` Next.js App Router + Tailwind dark-mode mobile-first UI: Breaking strip, AI & Startups tabs, For India / Global toggle, full filter bar, Story Cards (original title, 2-line summary, source badges, Read source & Official site links, country flag, language, score, tags, IST/local time ago, bookmark).
- [x] **3.4** Implement frontend views: Today, This week, Trending, Models timeline, Startup launches/funding feed, Saved items, Sources health page, Entities review page, and Submit-a-link modal.

## Milestone 4 (M4): Aggregators & Developer APIs
- [x] **4.1** Implement `hackernews` fetcher (top/new/Show HN).
- [x] **4.2** Implement `reddit` fetcher (`r/LocalLLaMA`, `r/singularity`, `r/startups`, `r/developersIndia` via permitted RSS/JSON API).
- [x] **4.3** Implement `github` fetcher (releases & new/trending repos by topics `llm`, `agents`, `mcp`, `rag`).
- [x] **4.4** Implement `huggingface` fetcher (new & trending models, datasets, spaces).
- [x] **4.5** Implement `arxiv` (`cs.AI`, `cs.CL`, `cs.LG`), `producthunt` (RSS/GraphQL), `paperswithcode` (ToS-checked), and `youtube` (channel RSS + optional Data API search + transcript summary) fetchers.

## Milestone 5 (M5): Indian Media, Regional Languages & Multi-Country Google News
- [x] **5.1** Configure India media sources in `config/sources.yaml` (Inc42, YourStory, Entrackr, Analytics India Magazine, MediaNama, Moneycontrol, ET Tech, Business Standard Tech, BusinessLine, PIB, MeitY, IndiaAI, Startup India — RSS/ToS compliant).
- [x] **5.2** Implement `google-news-rss` fetcher supporting multi-language/country parameters and add regional Indian language feeds (Kannada, Telugu, Tamil, Hindi, Malayalam, Marathi, Bengali) + global media feeds (TechCrunch, The Verge, VentureBeat, Wired, Ars Technica, Reuters/Bloomberg via permitted RSS/Google News, Crunchbase News, Sifted, Tech in Asia, TechNode).

## Milestone 6 (M6): Official-Lab Changelog Diffing, Breaking Alerts & SSE Live Updates
- [x] **6.1** Implement `changelog-diff` fetcher for official lab release notes/changelogs/status pages (OpenAI, Anthropic, Google/DeepMind, Meta, Mistral, xAI, DeepSeek, Qwen, Moonshot, Sarvam) persisting snapshots in `changelog_snapshots`.
- [x] **6.2** Implement idempotent breaking alert dispatcher (`Telegram` + `SMTP Email`) triggered when `isBreaking` is true and score >= `BREAKING_MIN_SCORE`.
- [x] **6.3** Implement `GET /api/stream` SSE endpoint in `/apps/api` and wire live `"N new updates"` banner in `/apps/web`.

## Milestone 7 (M7): Daily/Weekly Digests, Trends, Source Health, Tests & Deployment
- [x] **7.1** Implement tiered `node-cron` scheduler (hot 5–10m, normal 30m, slow 6h), daily `08:00 Asia/Kolkata` digest, Sunday weekly summary (`SMART_MODEL`), weekly trend detection (`mostMentionedEntities`, `risingTopics`), and GitHub Actions fallback workflow.
- [x] **7.2** Write automated Vitest suite for normalization, URL canonicalization, deduplication & primary-source selection, `zod` validation, and UTC/IST/30-day-backfill date logic.
- [x] **7.3** Write comprehensive `README.md` covering local setup, Docker Compose, adding sources via YAML, running tests, and deploying to Vercel + Render/Railway.
- [x] **7.4** Run `pnpm install`, typecheck, build all workspaces, and execute `pnpm test` to verify end-to-end health.

## Milestone 8 (M8): Cloud Production Deployment, Ecosystem Hubs, Jobs Copilot & Polish
- [x] **8.1** Deploy full-stack **Vercel Services** (`apps/web` + `apps/api`) with private **Vercel Blob Cloud DB** (`packages/shared/src/memory-db-engine.ts`, `blob-db.ts`), embedded configs, hourly **Vercel Schedules** (`/api/cron/poll`), and **Gemini 3.5 Flash Lite** with 429 quota circuit breaker.
- [x] **8.2** Launch **AI Tools & Pricing Directory** (`/directory`, 41 curated tools with side-by-side Compare Table), **Bengaluru Hub** (`/bengaluru`, 14 events/grants + live Bengaluru stories), **Watchlist** CRUD, and public **RSS 2.0 / JSON Feed 1.1** outputs.
- [x] **8.3** Build **Bengaluru Startup Jobs & AI Apply Copilot** (`/jobs`, `GET /api/jobs`, `POST /api/jobs/tailor`, 28 official Greenhouse/Lever/Ashby startup ATS boards, >₹10k stipend & ≥5 LPA filtering, resume-match ranking, private browser-only Resume Vault, and Zod validation).
- [x] **8.4** Add production polish: SVG/ICO favicon, `robots.ts`, `sitemap.ts`, OpenGraph/RSS metadata, branded `not-found.tsx` & `error.tsx`, global `<Footer />`, shared persistent `localStorage` bookmarks, error-and-retry states, and expanded unit tests (`memory-db-engine.test.ts`, `jobs-engine.test.ts`, ATS config validation).
