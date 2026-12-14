# PulseAI Hub

**PulseAI Hub** is an automated AI & Startups intelligence platform built **India-first, global-second**. It continuously aggregates updates from official AI lab changelogs, developer APIs (Hacker News, Reddit, GitHub, Hugging Face, arXiv, Product Hunt, YouTube), Indian & global tech media, and regional Indian language feeds—deduplicating, enriching with Anthropic (`zod`-validated), alerting on breaking releases, and serving a dark-mode Next.js interface with live SSE updates.

---

## Architecture & Folders

```text
pulse ai hub/
├── .kiro/
│   ├── hooks/pulseai-hooks.json        # Kiro v1 JSON hooks (config check, guardrails, tests)
│   ├── specs/pulseai-hub/              # Spec-driven docs: requirements.md, design.md, tasks.md
│   └── steering/                       # product.md, tech.md, structure.md
├── apps/
│   ├── web/                            # Next.js (App Router) + Tailwind dark-mode frontend
│   ├── api/                            # Express TypeScript REST API + SSE (/api/stream)
│   └── worker/                         # Tiered node-cron scheduler, fetchers, enrichment, digests
├── packages/
│   └── shared/                         # Shared zod schemas, URL/date/dedupe/region utils, Mongo indexes
├── config/
│   ├── sources.yaml                    # Declarative source registry (edit YAML only to add sources)
│   └── entities.json                   # Tracked labs, models, tools, and startups
├── .github/workflows/poll-fallback.yml # Optional GitHub Actions fallback scheduler
├── docker-compose.yml                  # Runs mongo, api, worker, and web together
└── .env.example                        # Every environment variable documented
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ and `pnpm` (`corepack enable`)
- MongoDB 7 (local or via Docker)

### 1. Configure Environment
```bash
cp .env.example .env
```
Edit `.env` and set:
- `ANTHROPIC_API_KEY` (optional in dev if `ALLOW_HEURISTIC_FALLBACK=true`; required for live Claude enrichment & digests)
- `CHEAP_MODEL` (e.g., `claude-3-5-haiku-latest`) and `SMART_MODEL` (e.g., `claude-3-5-sonnet-latest`)
- `DAILY_LLM_BUDGET_USD` (default `2.50`)
- Optional: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `SMTP_*`, `GITHUB_TOKEN`, `YOUTUBE_API_KEY`

### 2. Install Dependencies
```bash
pnpm install
```

### 3. Start MongoDB & Run Services
Start MongoDB via Docker (or local `mongod`):
```bash
docker compose up -d mongo
```

Seed instant sample stories (or run a live poll):
```bash
pnpm seed:demo        # Instant sample stories relative to your system clock
# OR run a live one-shot fetch of hot sources:
pnpm poll:once -- --tier=hot
```

Start the API and Web frontend in development:
```bash
pnpm dev:api          # http://localhost:4000/health
pnpm dev:web          # http://localhost:3000
pnpm dev:worker       # Background tiered cron scheduler
```

### Full Docker Compose Run (All 4 Services)
```bash
docker compose up --build
```
- **Web UI:** `http://localhost:3000`
- **API:** `http://localhost:4000/health`
- **MongoDB:** `mongodb://localhost:27017/pulseai_hub`

---

## Adding a New Source (YAML Only)

Open `config/sources.yaml` and append a new entry—**no code changes required**:

```yaml
  - name: My New AI Blog
    type: rss                # rss | changelog-diff | hackernews | reddit | github | huggingface | arxiv | producthunt | google-news-rss | youtube
    url: https://example.com/feed.xml
    tier: 1                  # 1 = India, 2 = Asia (CN/JP/KR/SG/AE), 3 = Global
    country: IN
    language: en             # en, kn, te, ta, hi, ml, mr, bn, etc.
    pollInterval: normal     # hot (5-10m) | normal (30m) | slow (6h)
    enabled: true
    authority: 85
    sectionHint: ai          # optional: ai | startups
```

### Terms-of-Service & Compliance Notes
- **Social platforms (X, Instagram, LinkedIn)** are never scraped. Use the **Submit Link** button in the top navbar (`POST /api/submissions`) to legally curate social posts.
- All fetchers send a descriptive `User-Agent`, honor `robots.txt`, use conditional requests (`ETag` / `If-Modified-Since`), and isolate errors so one failing source never stops the pipeline.
- Any source blocked by `robots.txt` or ToS is automatically marked `skipped_tos_or_robots` on `/sources`.

---

## Verification & Tests

Run unit tests (normalization, URL canonicalization, deduplication, `zod` enrichment & config validation, UTC/IST/30-day backfill date logic):
```bash
pnpm test
```

Typecheck and build all workspaces:
```bash
pnpm typecheck
pnpm build
```

Trigger digests manually:
```bash
pnpm digest:daily
pnpm digest:weekly
```

---

## Production Deployment (Vercel + Render / Railway)

1. **Database:** Provision a free MongoDB Atlas M0 cluster and copy the connection string as `MONGODB_URI`.
2. **Backend API (`apps/api`) & Worker (`apps/worker`) on Render or Railway:**
   - Deploy two Docker services pointing to this repo using `apps/api/Dockerfile` (Web Service, port `4000`) and `apps/worker/Dockerfile` (Background Worker).
   - Set environment variables from `.env.example` (`MONGODB_URI`, `ANTHROPIC_API_KEY`, `CHEAP_MODEL`, `SMART_MODEL`, `DAILY_LLM_BUDGET_USD`, `CORS_ORIGIN=https://your-vercel-domain.vercel.app`, Telegram/SMTP secrets).
   - *(Optional)* Enable `.github/workflows/poll-fallback.yml` in GitHub Actions if you prefer serverless cron polling over a persistent worker dyno.
3. **Frontend (`apps/web`) on Vercel:**
   - Import the repo in Vercel and set **Root Directory** to `apps/web`.
   - Set `NEXT_PUBLIC_API_URL=https://your-api-host.onrender.com` and `NEXT_PUBLIC_DEFAULT_TIMEZONE=Asia/Kolkata`.
   - Deploy!
