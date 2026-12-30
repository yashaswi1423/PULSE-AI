# PulseAI Hub

**Live Production App:** [https://pulseai-hub.vercel.app](https://pulseai-hub.vercel.app)

**PulseAI Hub** is an automated, real-time **AI & Startups Intelligence Platform** built **India-first, global-second**. It continuously aggregates updates across **80 curated sources** (official AI lab changelogs, developer APIs, Indian & global tech media, and regional Indian language feeds), indexes **41 AI models/tools with pricing**, tracks **Bengaluru's startup & grant ecosystem**, and powers a shareable **VTU & Bengaluru Live Jobs Portal (Tech & Non-Tech)** across **45 official company ATS boards**.

---

## Key Features

| Module | Route | Highlights |
|---|---|---|
| **Live Intelligence Feed** | `/` | AI & Startups tabs, **For India / Global** ranking toggle, Breaking strip, Models Timeline, Launches & Funding, Weekly Trends, Custom Keyword Watchlist, Saved bookmarks, Live SSE updates, Copy Markdown Brief, and `Ctrl+K` Command Palette |
| **AI Tools & Pricing Directory** | `/directory` | 41 frontier models, Indian sovereign AI labs, coding IDEs, vibe-coding platforms, AI design tools, and Agent/MCP/RAG frameworks with transparent pricing & side-by-side **Compare Table** |
| **Bengaluru Hub** | `/bengaluru` | Bengaluru AI meetups, tech talks, hackathons, Karnataka ELEVATE grants, startup hubs (Koramangala, HSR, Indiranagar, Whitefield), plus live Bengaluru startup & funding news |
| **VTU & Bengaluru Jobs Portal** | `/jobs` | Shareable real-time Tech & Non-Tech portal pulling directly from **45 official Greenhouse, Lever & Ashby company ATS boards** (zero fake listings), VTU branch presets, multi-resume browser-private PDF Vault with stateless skill extraction, Full JD viewer, WhatsApp/link sharing, and **Gemini AI Tailor Copilot** |
| **Sources Health** | `/sources` | Real-time health diagnostics for all 80 declarative YAML sources (`healthy`, `degraded`, `failing`, `skipped_tos_or_robots`), live schedule view, and on-demand sync |
| **Entities & Discovery** | `/entities` | Automatic entity extraction with Approve / Merge / Dismiss review workflow |
| **Public Feeds & API** | `/api/feed.rss`, `/api/feed.json` | Standards-compliant **RSS 2.0** and **JSON Feed 1.1** outputs for Notion, n8n, Zapier, and RSS readers |

---

## Architecture & Monorepo Structure

```text
pulse ai hub/
├── apps/
│   ├── web/                            # Next.js 15 (App Router) + Tailwind dark-mode frontend
│   ├── api/                            # Express TypeScript REST API, SSE (/api/stream), Jobs Engine & Vercel Function
│   └── worker/                         # Tiered polling engine, fetchers, Gemini/Anthropic enrichment, digests & trends
├── packages/
│   └── shared/                         # Shared Zod schemas, URL/date/dedupe/region utils, MongoDB + Vercel Blob + local DB
├── config/
│   ├── sources.yaml                    # 80 declarative sources (edit YAML only to add sources)
│   ├── entities.json                   # Tracked labs, models, tools, and Indian startups
│   ├── ai-directory.json               # 41 AI models, IDEs, vibe-coding & design tools with pricing
│   ├── bengaluru-events.json           # Bengaluru meetups, hackathons, accelerators & grants
│   └── bengaluru-startups-ats.json     # 28 verified Bengaluru startup ATS boards + 6 seed discovery portals
├── vercel.json                         # Vercel Services (Next.js + Express) + Hourly Vercel Schedule (/api/cron/poll)
├── docker-compose.yml                  # Optional local MongoDB + API + Worker + Web stack
├── .github/workflows/poll-fallback.yml # Manual GitHub Actions fallback poller
└── .env.example                        # Full environment variable reference
```

---

## Production Stack (Vercel All-in-One)

PulseAI Hub runs end-to-end on **Vercel** using a single unified deployment (`vercel.json`):

1. **Vercel Services:** Hosts both `apps/web` (Next.js 15) and `apps/api` (Express on Fluid Compute) on the same domain (`https://pulseai-hub.vercel.app`) with `/api/*` and `/health` routed directly to the Express service.
2. **Cloud Persistence (Dual Backend):** Automatically selects the best database backend in priority order:
   - **MongoDB** when `MONGODB_URI` is configured (full native indexes & collections), OR
   - **Private Vercel Blob Cloud DB** (`BLOB_READ_WRITE_TOKEN`) storing a gzipped JSON snapshot (`db/pulseai-snapshot.json.gz`) with ETag conditional reads and automatic collection pruning, OR
   - **Local JSON DB** (`.data/pulseai-db.json`) in local development (`ALLOW_LOCAL_FILE_DB=true`).
3. **Automated Cloud Ingestion:** **Vercel Schedules** invokes `GET /api/cron/poll` every hour (`0 * * * *`) with `Authorization: Bearer $CRON_SECRET`, polling enabled sources, recomputing weekly trends, and flushing the cloud snapshot.
4. **LLM Enrichment & Copilot:** Supports **Google Gemini** (`gemini-3.5-flash-lite` / `gemini-3.5-flash` with automatic 429 quota circuit breaker), **Anthropic Claude**, or any **OpenAI-compatible API**, with a daily UTC spend cap (`DAILY_LLM_BUDGET_USD`) and rule-based heuristic fallback.

---

## REST API & Public Feeds

| Endpoint | Method | Description |
|---|---|---|
| `/health` | `GET` | Service status, active database backend, and UTC clock |
| `/api/items` | `GET` | Paginated, ranked/filtered stories (`section`, `mode`, `view`, `category`, `country`, `language`, `search`, `watchlistOnly`) |
| `/api/stats` | `GET` | Live counts, 7-day entity trends, rising topics, LLM provider & daily budget |
| `/api/directory` | `GET` | Filterable AI tools & models directory with pricing |
| `/api/bengaluru` | `GET` | Bengaluru events/grants + live Bengaluru startup & funding stories |
| `/api/jobs` | `GET` | Live Tech & Non-Tech openings across 45 official ATS boards with location, listed-pay & track filters |
| `/api/jobs/:id` | `GET` | Full live official ATS job description for any opening |
| `/api/jobs/parse-resume` | `POST` | Stateless in-RAM PDF/text skill & Tech/Non-Tech track extractor (zero server storage) |
| `/api/jobs/tailor` | `POST` | Zod-validated AI cover letter, recruiter cold email & resume tips generator (Tech & Non-Tech) |
| `/api/sources/health` | `GET` | Health & diagnostics for all configured YAML sources |
| `/api/entities` | `GET` / `PATCH` | Entity directory & discovered-entity review (`approve`, `dismiss`, `merge`) |
| `/api/watchlist` | `GET` / `POST` / `DELETE` | Custom keyword watchlist rules |
| `/api/submissions` | `POST` | Legal manual link curation (X, LinkedIn, Instagram, web) |
| `/api/sync` | `POST` | On-demand hot or full source sync |
| `/api/stream` | `GET` | Server-Sent Events (SSE) live update stream |
| `/api/feed.rss` | `GET` | Public RSS 2.0 feed |
| `/api/feed.json` | `GET` | Public JSON Feed 1.1 |
| `/api/cron/poll` | `GET` / `POST` | Authenticated scheduled polling endpoint (`CRON_SECRET`) |

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (22 recommended) and `pnpm` (`corepack enable`)
- *(Optional)* MongoDB 7 via Docker — or run zero-setup with `ALLOW_LOCAL_FILE_DB=true`

### 1. Configure Environment & Install
```bash
cp .env.example .env
pnpm install
```
Set `GEMINI_API_KEY` (or `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`) in `.env`, or keep `ALLOW_HEURISTIC_FALLBACK=true` for offline rule-based enrichment.

### 2. Seed or Poll Data
```bash
pnpm seed:demo              # Instant sample stories relative to system clock
# OR run a live one-shot poll of hot sources:
pnpm poll:once -- --tier=hot
```

### 3. Start Services
```bash
pnpm dev:api                # http://localhost:4000/health
pnpm dev:web                # http://localhost:3000
pnpm dev:worker             # Optional 24/7 local tiered cron scheduler
```

### Optional Docker Compose Stack
```bash
docker compose up --build
```

---

## Adding New Sources or Startup Boards (Config Only)

- **News / Lab Feeds:** Append an entry to `config/sources.yaml` (supports `rss`, `changelog-diff`, `hackernews`, `reddit`, `github`, `huggingface`, `arxiv`, `producthunt`, `google-news-rss`, `youtube`).
- **Bengaluru Startup Job Boards:** Append a Greenhouse, Lever, or Ashby board entry to `config/bengaluru-startups-ats.json`.

All fetchers send a descriptive `User-Agent`, honor `robots.txt`, use conditional `ETag` / `If-Modified-Since` requests, isolate per-source errors, and never scrape ToS-restricted social platforms (use **Submit** in the navbar or `POST /api/submissions` instead).

---

## Verification & Automated Tests

```bash
pnpm test          # Runs shared, worker, api unit tests + web typecheck
pnpm typecheck     # Typechecks all 4 workspace packages
pnpm build         # Compiles shared, worker, api, and Next.js production bundle
```

Manual digest triggers:
```bash
pnpm digest:daily
pnpm digest:weekly
```
