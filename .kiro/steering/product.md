---
inclusion: always
---

# Product Overview: PulseAI Hub

## Vision & Purpose
**PulseAI Hub** is an automated, real-time AI and Startup intelligence platform engineered with an **India-first, global-second** perspective. It continuously ingests, deduplicates, enriches, scores, and curates every relevant update across two primary sections—**AI** and **Startups**—for builders who vibe-code and ship websites, apps, RAG systems, and AI agents.

## Target Audience
- Builders, indie hackers, and full-stack developers who use AI IDEs, agents, MCP servers, RAG pipelines, and modern frameworks.
- Startup founders, operators, and AI product managers tracking launches, funding, policy, and ecosystem schemes—especially across India and Asia.

## Core Product Pillars
1. **India-First, Global-Second Ranking**
   - **Tier 1 (India):** National coverage plus major tech hubs (Karnataka/Bengaluru, Telangana/Hyderabad, Tamil Nadu, Maharashtra), IndiaAI Mission, MeitY, DPDP Act, Startup India / DPIIT, state schemes, and Indic/sovereign models.
   - **Tier 2 (Asia):** China, Japan, South Korea, Singapore, UAE.
   - **Tier 3 (Global):** Rest of the world.
   - Users switch seamlessly between **For India** (Tier 1 boosted) and **Global** views.

2. **Two Core Sections**
   - **AI:** Closed & open-weight models, benchmarks, pricing changes, deprecations, Indian sovereign/Indic models, Chinese labs, developer tooling (AI IDEs, vibe coding, agents, MCP, RAG, vector DBs, SDKs, OSS repos), AI product management, and builder-relevant AI policy/regulation.
   - **Startups:** Global and Indian launches, funding rounds, acquisitions, shutdowns, Product Hunt / Show HN launches (including micro-startups and small businesses), with **AI startups flagged separately**.

3. **Zero Hardcoded Entities & Time Neutrality**
   - Models, labs, products, and companies evolve monthly; all tracked entities live in `config/entities.json`, augmented by a **Discovered Entities** review queue extracted dynamically by the LLM.
   - The server never assumes a hardcoded date—all timestamps use the system clock, are persisted in UTC, and are rendered in the viewer's timezone (defaulting to `Asia/Kolkata`).

4. **High Signal, Complete Attribution & Legal Compliance**
   - Stories are deduplicated and merged across sources, preserving the earliest and most authoritative source as primary while listing every source link alongside official websites, GitHub repos, or documentation URLs.
   - Social platforms (X, Instagram, LinkedIn) are never scraped; manual link submission and curated lists cover social signals legally. Any source whose `robots.txt` or Terms of Service forbid automated fetching is skipped transparently.

5. **Real-Time & Scheduled Delivery**
   - Live web UI updates via Server-Sent Events (SSE) with a `"N new updates"` banner.
   - Instant **Breaking Alerts** (Telegram + Email) for major model releases or major funding events.
   - **Daily Digest** at `08:00 IST` (Top 10 AI + Top 10 Startups, India & Global separated) and **Sunday Weekly Summary** with entity trends and rising topics.
