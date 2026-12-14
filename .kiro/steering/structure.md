---
inclusion: always
---

# Project Structure & Conventions: PulseAI Hub

## Repository Layout
```text
pulseai-hub/
├── .kiro/
│   ├── hooks/                     # Kiro v1 JSON automation hooks
│   ├── specs/
│   │   └── pulseai-hub/
│   │       ├── requirements.md    # EARS-format requirements (Phase 1)
│   │       ├── design.md          # Architecture & data design (Phase 2)
│   │       └── tasks.md           # Milestone-aligned implementation tasks (Phase 3)
│   └── steering/                  # Always-loaded product, tech, and structure guidance
│       ├── product.md
│       ├── tech.md
│       └── structure.md
├── apps/
│   ├── web/                       # Next.js (App Router) + Tailwind dark-mode frontend
│   ├── api/                       # Express TypeScript REST API + SSE server
│   └── worker/                    # Tiered polling scheduler, fetchers, enrichment, alerts, digests
├── packages/
│   └── shared/                    # Shared types, zod schemas, config loaders, date/URL utils
├── config/
│   ├── sources.yaml               # Declarative source registry (edit YAML only to add sources)
│   └── entities.json              # Tracked labs, models, tools, and organizations
├── .github/
│   └── workflows/                 # Optional CI and scheduled fallback ingestion workflow
├── docker-compose.yml             # Orchestrates web, api, worker, and mongo
├── .env.example                   # Fully documented environment variables
├── package.json                   # Root workspace scripts
├── pnpm-workspace.yaml            # Workspace definition
└── README.md                      # Setup, adding sources, verification, and deployment guide
```

## Module Boundaries & Ownership
- **`/packages/shared`**: Zero framework lock-in (no Express/Next.js dependencies). Exports canonical domain types, `zod` schemas (including LLM enrichment response schema and `sources.yaml` / `entities.json` schemas), URL canonicalization, normalization helpers, and date/timezone helpers.
- **`/apps/worker`**:
  - `src/fetchers/`: Pluggable fetcher modules conforming to a single `SourceFetcher` interface (`rss`, `changelog-diff`, `hackernews`, `reddit`, `github`, `huggingface`, `arxiv`, `producthunt`, `paperswithcode`, `google-news-rss`, `youtube`).
  - `src/pipeline/`: Normalization, canonical/similarity deduplication, URL-hash cache check, Anthropic enrichment, translation handling, threshold filtering + audit storage, entity discovery, and breaking alert trigger.
  - `src/schedulers/`: Tiered `node-cron` polling loops, daily 08:00 IST digest job, Sunday weekly summary & trend computation job.
  - `src/notifiers/`: Telegram Bot and Email notification adapters.
- **`/apps/api`**:
  - `src/routes/`: `items`, `entities`, `sources`, `stats`, `submissions`, `stream` (SSE), `health`.
  - `src/middleware/`: `zod` validation, rate limiting, CORS, `pino` request logging, error handler.
- **`/apps/web`**:
  - App Router pages for main feed (`AI` / `Startups`), `Today`, `This week`, `Trending`, `Models timeline`, `Startups launches/funding`, `Saved items`, `Sources health`, `Entities` (including discovered-entities review), and `Submit a link`.

## Naming & Coding Conventions
- **Files & Folders:** `kebab-case` for files and directories; `PascalCase` for React components.
- **Schemas & Types:** Define `zod` schemas first in `/packages/shared` and infer TypeScript types via `z.infer<typeof Schema>`.
- **Environment Config:** Parse and validate all env vars once at startup using `zod`; fail fast with clear messages on missing required secrets.
- **Tests:** Co-locate unit tests as `*.test.ts` beside source modules or under `tests/` within each package/app, runnable via `pnpm test`.
