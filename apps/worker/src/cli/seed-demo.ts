import {
  closeMongo,
  connectMongo,
  ensureIndexes,
  loadEntitiesConfig,
  loadSourcesConfig,
  nowUtc,
  type EntityDocument,
  type RawFetchedItem,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { ingestRawItems, syncTrackedEntitiesFromConfig } from "../pipeline/ingest.js";
import { computeWeeklyTrends } from "../jobs/trends.js";

/**
 * Seeds realistic sample stories relative to the current system clock (never hardcoded dates)
 * so you can verify the full UI/API immediately even offline.
 */
async function main(): Promise<void> {
  const { db } = await connectMongo(env.MONGODB_URI);
  await ensureIndexes(db);

  const entities = loadEntitiesConfig(env.CONFIG_DIR);
  const sources = loadSourcesConfig(env.CONFIG_DIR);
  await syncTrackedEntitiesFromConfig(db, entities);

  const now = nowUtc();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

  const sampleBatches: Array<{
    source: (typeof sources)[number];
    items: RawFetchedItem[];
  }> = [
    {
      source: {
        name: "Sarvam AI Blog & Updates",
        type: "changelog-diff",
        url: "https://www.sarvam.ai/blogs",
        tier: 1,
        country: "IN",
        language: "en",
        pollInterval: "hot",
        enabled: true,
        authority: 100,
        sectionHint: "ai",
        regionTags: ["india", "karnataka", "bengaluru"],
      },
      items: [
        {
          title: "Announcing Indic Open-Weight Reasoning Model Release with 10-Language Voice & RAG Benchmarks",
          url: "https://www.sarvam.ai/blogs/indic-open-weight-release",
          publishedAt: hoursAgo(1.5),
          rawText:
            "Bengaluru sovereign AI lab announces major open-weight reasoning model release with top Kannada, Hindi, Telugu, and Tamil benchmarks plus low-latency API pricing. GitHub: https://github.com/sarvamai/indic-eval Docs: https://docs.sarvam.ai Official: https://www.sarvam.ai",
        },
      ],
    },
    {
      source: {
        name: "Analytics India Magazine",
        type: "rss",
        url: "https://analyticsindiamag.com/feed/",
        tier: 1,
        country: "IN",
        language: "en",
        pollInterval: "normal",
        enabled: true,
        authority: 85,
        sectionHint: "ai",
        regionTags: ["india", "karnataka", "bengaluru"],
      },
      items: [
        // Intentionally near-duplicate headline to showcase multi-source merging (+1 merged source badge)
        {
          title: "Indic Open-Weight Reasoning Model Released with 10-Language Voice & RAG Benchmarks",
          url: "https://analyticsindiamag.com/indic-open-weight-reasoning-model-benchmarks",
          publishedAt: hoursAgo(1),
          rawText:
            "Coverage of the new Bengaluru open-weight Indic model benchmarks and developer inference pricing.",
        },
        {
          title: "IndiaAI Mission Opens Fresh GPU Compute & BharatGen Multilingual Dataset Grants for Builders",
          url: "https://analyticsindiamag.com/indiaai-mission-bharatgen-gpu-grants",
          publishedAt: hoursAgo(5),
          rawText:
            "MeitY and IndiaAI Mission expand subsidized GPU clusters and open Indic datasets for sovereign models and startups. Official: https://indiaai.gov.in",
        },
      ],
    },
    {
      source: {
        name: "Inc42",
        type: "rss",
        url: "https://inc42.com/feed/",
        tier: 1,
        country: "IN",
        language: "en",
        pollInterval: "hot",
        enabled: true,
        authority: 85,
        sectionHint: "startups",
        regionTags: ["india", "karnataka", "bengaluru"],
      },
      items: [
        {
          title: "Bengaluru Agentic DevTools Startup Raises $14M Series A to Automate Enterprise RAG Workflows",
          url: "https://inc42.com/buzz/bengaluru-agentic-devtools-series-a",
          publishedAt: hoursAgo(3),
          rawText:
            "An AI startup in Bengaluru building MCP server orchestration and hybrid vector DB pipelines raises $14M Series A led by India and Singapore VCs. Official site: https://agentops-blr.example.in",
        },
        {
          title: "Karnataka & Telangana Announce Joint DeepTech Accelerator Grants Under Startup India DPIIT",
          url: "https://inc42.com/buzz/karnataka-telangana-deeptech-grants",
          publishedAt: hoursAgo(9),
          rawText:
            "State startup cells in Bengaluru and Hyderabad open cohort grants, demo day access, and cloud credits for early-stage AI and micro-startups. Official: https://www.startupindia.gov.in",
        },
      ],
    },
    {
      source: {
        name: "GitHub AI & Agent Repos",
        type: "github",
        url: "https://api.github.com/search/repositories",
        tier: 3,
        country: "GLOBAL",
        language: "en",
        pollInterval: "normal",
        enabled: true,
        authority: 85,
        sectionHint: "ai",
        regionTags: [],
      },
      items: [
        {
          title: "Open-Source MCP Server Toolkit for Local RAG & AI IDE Coding Agents Hits 6,200 Stars",
          url: "https://github.com/modelcontextprotocol/servers",
          publishedAt: hoursAgo(4.5),
          rawText:
            "Developer tooling framework simplifying MCP tool discovery, local vector DB search, and multi-agent vibe-coding workflows across AI IDEs. Docs: https://modelcontextprotocol.io/introduction",
        },
      ],
    },
    {
      source: {
        name: "Kannada AI & Startups News",
        type: "google-news-rss",
        url: "https://news.google.com/rss/search",
        tier: 1,
        country: "IN",
        language: "kn",
        pollInterval: "slow",
        enabled: true,
        authority: 72,
        sectionHint: "startups",
        regionTags: ["india", "karnataka", "bengaluru"],
      },
      items: [
        {
          title: "ಬೆಂಗಳೂರಿನಲ್ಲಿ ಹೊಸ AI ಸ್ಟಾರ್ಟ್‌ಅಪ್ ಹಬ್ ಮತ್ತು ಡೆವಲಪರ್ ಗ್ರಾಂಟ್ ಘೋಷಣೆ",
          url: "https://news.google.com/articles/kannada-ai-hub-bengaluru",
          publishedAt: hoursAgo(7),
          rawText:
            "Karnataka launches new Bengaluru AI startup hub and developer compute grant supporting Indic language models and small business SaaS builders.",
        },
      ],
    },
    {
      source: {
        name: "DeepSeek API News & Releases",
        type: "changelog-diff",
        url: "https://api-docs.deepseek.com/news/",
        tier: 2,
        country: "CN",
        language: "en",
        pollInterval: "hot",
        enabled: true,
        authority: 100,
        sectionHint: "ai",
        regionTags: [],
      },
      items: [
        {
          title: "Major Open-Weight Coding Model Ships 256K Context Window with 60% Lower Inference Pricing",
          url: "https://api-docs.deepseek.com/news/open-weight-coding-256k",
          publishedAt: hoursAgo(2.5),
          rawText:
            "Frontier Chinese lab releases open-weight reasoning and coding model with major API pricing cuts, native tool calling, and agent benchmarks. GitHub: https://github.com/deepseek-ai Docs: https://api-docs.deepseek.com",
        },
      ],
    },
    {
      source: {
        name: "Product Hunt Daily Launches",
        type: "producthunt",
        url: "https://www.producthunt.com/feed",
        tier: 3,
        country: "US",
        language: "en",
        pollInterval: "normal",
        enabled: true,
        authority: 80,
        sectionHint: "startups",
        regionTags: [],
      },
      items: [
        {
          title: "Show HN & Product Hunt Launch: VibeFlow — Browser-Native Visual Agent Builder for Micro-SaaS",
          url: "https://www.producthunt.com/posts/vibeflow-agent-builder",
          publishedAt: hoursAgo(6),
          rawText:
            "Bootstrapped two-person AI startup launches visual MCP and RAG workflow builder for indie makers shipping full-stack apps in hours. Official: https://vibeflow.example.dev",
        },
      ],
    },
  ];

  for (const batch of sampleBatches) {
    const res = await ingestRawItems(db, batch.items, batch.source, entities);
    logger.info({ source: batch.source.name, ...res }, "Seeded demo batch");
  }

  // Seed two realistic "discovered" entities so the operator can test Approve / Merge / Dismiss immediately
  const entitiesCol = db.collection<EntityDocument>("entities");
  const discoveredSamples: EntityDocument[] = [
    {
      slug: "vibeflow",
      name: "VibeFlow",
      aliases: [],
      type: "startup",
      country: "US",
      tier: 3,
      officialUrl: "https://vibeflow.example.dev",
      githubUrl: null,
      docsUrl: null,
      status: "discovered",
      mentionCount: 3,
      lastSeenAt: now,
      sampleItemIds: [],
      mergedIntoSlug: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      slug: "agentops-blr",
      name: "AgentOps Bengaluru",
      aliases: [],
      type: "startup",
      country: "IN",
      tier: 1,
      officialUrl: "https://agentops-blr.example.in",
      githubUrl: null,
      docsUrl: null,
      status: "discovered",
      mentionCount: 4,
      lastSeenAt: now,
      sampleItemIds: [],
      mergedIntoSlug: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const d of discoveredSamples) {
    await entitiesCol.updateOne({ slug: d.slug }, { $setOnInsert: d }, { upsert: true });
  }

  await computeWeeklyTrends(db, now);
  logger.info("Demo seed completed");
  await closeMongo();
}

main().catch((err) => {
  logger.error({ err }, "Demo seed failed");
  process.exit(1);
});
