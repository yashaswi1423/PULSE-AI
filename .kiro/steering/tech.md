---
inclusion: always
---

# Technology Stack & Engineering Constraints

## Language & Monorepo
- **Language:** TypeScript (strict mode) across all workspaces.
- **Runtime:** Node.js 20+ LTS.
- **Package Manager / Workspaces:** `pnpm` workspaces (well-known, fast, deterministic lockfile).

## Applications & Packages
- **Frontend (`/apps/web`):** Next.js (App Router), React, Tailwind CSS (mobile-first, dark mode default), Server-Sent Events (`EventSource`) for live updates.
- **Backend API (`/apps/api`):** Node.js + Express (TypeScript), `zod` validation, `express-rate-limit`, `cors`, `helmet`, `pino` structured logging, SSE stream endpoint, optional GraphQL extension.
- **Worker / Ingestion Pipeline (`/apps/worker`):** Node.js (TypeScript), `node-cron` tiered scheduler (plus optional GitHub Actions fallback workflow), pluggable source fetchers, `rss-parser`, `cheerio` (for permitted official changelog diffing only), `robots-parser`, `@anthropic-ai/sdk`, `nodemailer`, `telegraf` (or Telegram Bot API via native `fetch`).
- **Shared Package (`/packages/shared`):** Shared TypeScript interfaces, `zod` schemas, config loaders (`js-yaml`), URL canonicalization, normalization utilities, date/timezone helpers, and entity matching helpers.

## Data & Persistence
- **Database:** MongoDB (via official `mongodb` driver or `mongoose`) with indexes on `section`, `category`, `country`, `language`, `publishedAt`, `relevanceScore`, and unique URL hashes.
- **Caching / Deduplication:** MongoDB URL-hash cache collection to prevent double-processing; title + lightweight local similarity matching (avoiding extra paid embedding APIs unless explicitly approved by the user).

## LLM & External Integrations
- **LLM Provider:** Anthropic API (`@anthropic-ai/sdk`).
  - Model names MUST come from environment variables (`CHEAP_MODEL` for tagging/enrichment, `SMART_MODEL` for digests/summaries). Never hardcode model IDs in code.
  - Strict JSON outputs validated with `zod`.
  - Enforced daily LLM spend cap via `DAILY_LLM_BUDGET_USD`.
- **Paid Services Policy:** Always ask the user before introducing any new paid service or paid API tier. Prefer free tiers, self-hosted OSS, or official free APIs by default.
- **Compliance & Politeness:**
  - Descriptive `User-Agent` header on all outbound HTTP requests.
  - Conditional HTTP requests (`ETag`, `If-Modified-Since`) and exponential backoff on failures/429s.
  - Strictly honor `robots.txt` and site Terms of Service; skip disallowed sources and log the reason in source health.
  - Never scrape X, Instagram, or LinkedIn.

## Infrastructure & Testing
- **Containers:** Docker & `docker-compose.yml` defining `web`, `api`, `worker`, and `mongo`.
- **Testing:** `vitest` (fast, TypeScript-native) for unit and integration tests covering normalization, deduplication, `zod` JSON validation, and UTC/timezone/backfill date logic.
- **Deployment Targets:** Vercel (`apps/web`) + Render or Railway (`apps/api`, `apps/worker`) + MongoDB.

## Non-Negotiable Code Rules
1. Never hardcode the current date; always derive time from the system clock, store UTC, display in viewer timezone (default `Asia/Kolkata`).
2. Never hardcode model, product, or company names in business logic; load from `config/entities.json` and database-backed discovered entities.
3. Adding a new data source must only require editing `config/sources.yaml`.
4. A single failing source must never crash or stall the rest of the ingestion pipeline.
