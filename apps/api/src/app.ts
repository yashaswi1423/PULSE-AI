import crypto from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { pinoHttp } from "pino-http";
import type { Db, Filter } from "mongodb";
import { ZodError } from "zod";
import {
  canonicalizeUrl,
  computeRankingScore,
  connectMongo,
  ensureIndexes,
  EntityReviewBodySchema,
  flushCloudDb,
  getDbBackendName,
  ItemsQuerySchema,
  loadAiDirectoryConfig,
  loadBengaluruEventsConfig,
  loadEntitiesConfig,
  loadSourcesConfig,
  nowUtc,
  PollIntervalSchema,
  reloadCloudDbIfStale,
  SubmissionBodySchema,
  utcDateKey,
  WatchlistBodySchema,
  type EntityDocument,
  type PollInterval,
  type SourceHealthDocument,
  type StoryDocument,
  type WatchlistDocument,
} from "@pulseai/shared";
import {
  computeWeeklyTrends,
  processPendingSubmissions,
  runPollTier,
} from "@pulseai/worker";
import { env } from "./env.js";
import { logger } from "./logger.js";
import {
  generateTailoredApplication,
  getLiveBengaluruStartupJobs,
  getLiveJobDetailById,
  parseResumeInput,
  ParseResumeSchema,
  scoreJobForProfile,
  TailorRequestSchema,
  type CandidateMatchInput,
  type RoleCategory,
  type RoleTrack,
} from "./jobs-engine.js";

const IS_VERCEL = Boolean(process.env.VERCEL);
let cloudSyncInFlight = false;
let cloudSyncTier: PollInterval | "all" | null = null;

async function runCloudSyncNow(db: Db, tier: PollInterval | "all"): Promise<{
  skipped: boolean;
  tier: PollInterval | "all";
  itemsCount: number;
}> {
  if (cloudSyncInFlight) {
    const itemsCount = await db.collection<StoryDocument>("items").countDocuments({});
    return { skipped: true, tier: cloudSyncTier ?? tier, itemsCount };
  }
  cloudSyncInFlight = true;
  cloudSyncTier = tier;
  const now = nowUtc();
  try {
    await db.collection("worker_status").updateOne(
      { _id: "main" as unknown as never },
      {
        $set: {
          status: "polling",
          currentTier: tier,
          lastHeartbeatAt: now,
          schedules: {
            hot: "Hourly (Vercel Schedule) + On-Demand Sync",
            normal: "Hourly (Vercel Schedule)",
            slow: "On-Demand (tier=all)",
          },
        },
        $setOnInsert: { startedAt: now },
      },
      { upsert: true }
    );
    await runPollTier(db, tier);
    await computeWeeklyTrends(db);
    const doneAt = nowUtc();
    await db.collection("worker_status").updateOne(
      { _id: "main" as unknown as never },
      {
        $set: {
          status: "idle",
          currentTier: null,
          lastHeartbeatAt: doneAt,
          lastSyncAt: doneAt,
          lastSyncTier: tier,
          lastError: null,
        },
      },
      { upsert: true }
    );
    await flushCloudDb(true);
    const itemsCount = await db.collection<StoryDocument>("items").countDocuments({});
    return { skipped: false, tier, itemsCount };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err: message, tier }, "Cloud sync execution failed");
    await db
      .collection("worker_status")
      .updateOne(
        { _id: "main" as unknown as never },
        {
          $set: {
            status: "idle",
            currentTier: null,
            lastHeartbeatAt: nowUtc(),
            lastError: message.slice(0, 500),
          },
        },
        { upsert: true }
      )
      .catch(() => undefined);
    await flushCloudDb().catch(() => undefined);
    throw err;
  } finally {
    cloudSyncInFlight = false;
    cloudSyncTier = null;
  }
}

export function createApp(db: Db): express.Express {
  const app = express();

  app.set("trust proxy", 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  const allowedOrigins = env.CORS_ORIGIN.split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  app.use(
    cors({
      origin: allowedOrigins.includes("*") ? true : allowedOrigins,
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    })
  );
  const defaultJsonParser = express.json({ limit: "256kb" });
  app.use((req, res, next) => {
    if (req.path === "/api/jobs/parse-resume") {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(pinoHttp({ logger }));
  app.use((_req, _res, next) => {
    reloadCloudDbIfStale()
      .then(() => next())
      .catch(next);
  });

  const standardLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many requests; please slow down." },
  });

  const submissionLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.SUBMISSION_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Submission rate limit exceeded; try again shortly." },
  });

  app.use("/api", standardLimiter);

  // ---------------------------------------------------------------------------
  // GET /health
  // ---------------------------------------------------------------------------
  app.get("/health", async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({
        status: "ok",
        database: getDbBackendName(),
        utcNow: nowUtc().toISOString(),
      });
    } catch (err) {
      logger.error({ err }, "Health check DB ping failed");
      res.status(503).json({
        status: "degraded",
        database: "disconnected",
        utcNow: nowUtc().toISOString(),
      });
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/items
  // ---------------------------------------------------------------------------
  app.get("/api/items", async (req, res, next) => {
    try {
      const q = ItemsQuerySchema.parse(req.query);
      const now = nowUtc();
      const filter: Filter<StoryDocument> = {};

      if (q.section) filter.section = q.section;
      if (q.category) filter.category = q.category;
      if (q.country) filter.country = q.country.toUpperCase();
      if (q.tier) filter.tier = q.tier as 1 | 2 | 3;
      if (q.language) filter.language = q.language.toLowerCase();
      if (q.sourceType) filter.sourceType = q.sourceType;
      if (q.minScore) filter.relevanceScore = { $gte: q.minScore };
      if (q.isAiStartup !== undefined) filter.isAiStartup = q.isAiStartup;
      if (q.isBreaking !== undefined) filter.isBreaking = q.isBreaking;

      // Dedicated views
      if (q.view === "today") {
        filter.publishedAt = { $gte: new Date(now.getTime() - 24 * 3_600_000) };
      } else if (q.view === "week") {
        filter.publishedAt = { $gte: new Date(now.getTime() - 7 * 86_400_000) };
      } else if (q.view === "models") {
        filter.category = { $in: ["ai-model", "open-weight-model"] };
      } else if (q.view === "launches") {
        filter.category = { $in: ["launch", "funding", "startup"] };
      }

      if (q.from || q.to) {
        const dateFilter: Record<string, Date> = {};
        if (q.from) dateFilter.$gte = new Date(q.from);
        if (q.to) {
          const end = new Date(q.to);
          if (q.to.length === 10) end.setUTCHours(23, 59, 59, 999);
          dateFilter.$lte = end;
        }
        filter.publishedAt = { ...(filter.publishedAt as object | undefined), ...dateFilter };
      }

      if (q.search && q.search.length > 0) {
        const regex = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [
          { title: regex },
          { summary: regex },
          { tags: regex },
          { "entities.name": regex },
          { sourceName: regex },
        ];
      }

      if (q.watchlistOnly) {
        const rules = await db.collection<WatchlistDocument>("watchlist").find({}).toArray();
        if (rules.length === 0) {
          res.json({
            items: [],
            pagination: { page: q.page, limit: q.limit, total: 0, totalPages: 0 },
            mode: q.mode,
            utcNow: now.toISOString(),
          });
          return;
        }
        const kwPattern = rules
          .map((r) => r.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("|");
        const kwRegex = new RegExp(kwPattern, "i");
        const watchOr = [{ title: kwRegex }, { summary: kwRegex }, { tags: kwRegex }, { "entities.name": kwRegex }];
        filter.$and = [...((filter.$and as Filter<StoryDocument>[] | undefined) ?? []), { $or: watchOr }];
      }

      const itemsCol = db.collection<StoryDocument>("items");
      const total = await itemsCol.countDocuments(filter);

      const skip = (q.page - 1) * q.limit;

      if (q.sort === "latest" || q.view === "models") {
        const docs = await itemsCol
          .find(filter)
          .sort({ publishedAt: -1 })
          .skip(skip)
          .limit(q.limit)
          .toArray();
        res.json({
          items: docs,
          pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
          mode: q.mode,
          utcNow: now.toISOString(),
        });
        return;
      }

      if (q.sort === "score") {
        const docs = await itemsCol
          .find(filter)
          .sort({ relevanceScore: -1, publishedAt: -1 })
          .skip(skip)
          .limit(q.limit)
          .toArray();
        res.json({
          items: docs,
          pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
          mode: q.mode,
          utcNow: now.toISOString(),
        });
        return;
      }

      // Ranked mode: India-first boost when mode === 'india', Global score+recency otherwise
      const windowLimit = Math.min(400, skip + q.limit + 120);
      const candidates = await itemsCol
        .find(filter)
        .sort({ publishedAt: -1 })
        .limit(windowLimit)
        .toArray();

      const ranked = candidates
        .map((item) => ({
          item,
          rankScore: computeRankingScore({
            relevanceScore: item.relevanceScore,
            tier: item.tier,
            indiaRelevance: item.indiaRelevance,
            publishedAt: new Date(item.publishedAt),
            mode: q.mode,
            now,
          }),
        }))
        .sort((a, b) => b.rankScore - a.rankScore)
        .slice(skip, skip + q.limit)
        .map(({ item, rankScore }) => ({ ...item, rankScore }));

      res.json({
        items: ranked,
        pagination: { page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) },
        mode: q.mode,
        utcNow: now.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/items/:id
  // ---------------------------------------------------------------------------
  app.get("/api/items/:id", async (req, res, next) => {
    try {
      const item = await db.collection<StoryDocument>("items").findOne({ id: req.params.id });
      if (!item) {
        res.status(404).json({ error: "Item not found" });
        return;
      }
      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/entities & PATCH /api/entities/:slug
  // ---------------------------------------------------------------------------
  app.get("/api/entities", async (req, res, next) => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const search = typeof req.query.search === "string" ? req.query.search.trim() : undefined;

      const filter: Filter<EntityDocument> = {};
      if (status && ["tracked", "discovered", "dismissed"].includes(status)) {
        filter.status = status as EntityDocument["status"];
      }
      if (search) {
        const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ name: regex }, { aliases: regex }, { slug: regex }];
      }

      const col = db.collection<EntityDocument>("entities");
      let entities = await col.find(filter).sort({ mentionCount: -1, name: 1 }).limit(300).toArray();

      // If DB hasn't been synced by worker yet, fall back cleanly to config/entities.json
      if (entities.length === 0 && (!status || status === "tracked") && !search) {
        const cfg = loadEntitiesConfig(env.CONFIG_DIR);
        const now = nowUtc();
        entities = cfg.map((e) => ({
          ...e,
          officialUrl: e.officialUrl ?? null,
          githubUrl: e.githubUrl ?? null,
          docsUrl: e.docsUrl ?? null,
          status: "tracked" as const,
          mentionCount: 0,
          lastSeenAt: now,
          sampleItemIds: [],
          mergedIntoSlug: null,
          createdAt: now,
          updatedAt: now,
        })) as unknown as typeof entities;
      }

      const counts = {
        tracked: await col.countDocuments({ status: "tracked" }),
        discovered: await col.countDocuments({ status: "discovered" }),
        dismissed: await col.countDocuments({ status: "dismissed" }),
      };

      res.json({ entities, counts });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/api/entities/:slug", async (req, res, next) => {
    try {
      const body = EntityReviewBodySchema.parse(req.body);
      const col = db.collection<EntityDocument>("entities");
      const existing = await col.findOne({ slug: req.params.slug });
      if (!existing) {
        res.status(404).json({ error: "Entity not found" });
        return;
      }

      const now = nowUtc();
      if (body.action === "approve") {
        await col.updateOne(
          { slug: existing.slug },
          {
            $set: {
              status: "tracked",
              officialUrl: body.officialUrl !== undefined ? body.officialUrl : existing.officialUrl,
              githubUrl: body.githubUrl !== undefined ? body.githubUrl : existing.githubUrl,
              docsUrl: body.docsUrl !== undefined ? body.docsUrl : existing.docsUrl,
              updatedAt: now,
            },
          }
        );
      } else if (body.action === "dismiss") {
        await col.updateOne(
          { slug: existing.slug },
          { $set: { status: "dismissed", updatedAt: now } }
        );
      } else if (body.action === "merge") {
        if (!body.targetSlug) {
          res.status(400).json({ error: "targetSlug is required for merge action" });
          return;
        }
        const target = await col.findOne({ slug: body.targetSlug });
        if (!target) {
          res.status(404).json({ error: "Target entity not found" });
          return;
        }
        await col.updateOne(
          { slug: target.slug },
          {
            $addToSet: { aliases: existing.name },
            $inc: { mentionCount: existing.mentionCount },
            $set: { updatedAt: now },
          }
        );
        await col.updateOne(
          { slug: existing.slug },
          { $set: { status: "dismissed", mergedIntoSlug: target.slug, updatedAt: now } }
        );
      }

      await flushCloudDb();
      const updated = await col.findOne({ slug: existing.slug });
      res.json({ entity: updated });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/directory (AI Models, Coding IDEs, Vibe-Coding & AI Design Tools with Website & Pricing)
  // ---------------------------------------------------------------------------
  app.get("/api/directory", async (req, res, next) => {
    try {
      const category = typeof req.query.category === "string" ? req.query.category.trim() : "";
      const pricingModel = typeof req.query.pricingModel === "string" ? req.query.pricingModel.trim() : "";
      const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";

      const allItems = loadAiDirectoryConfig(env.CONFIG_DIR);
      const filtered = allItems.filter((item) => {
        if (category && item.category !== category) return false;
        if (pricingModel && item.pricingModel !== pricingModel) return false;
        if (search) {
          const hay = `${item.name} ${item.tagline} ${item.pricingDetails} ${item.tags.join(" ")}`.toLowerCase();
          return hay.includes(search);
        }
        return true;
      });

      const categoryCounts: Record<string, number> = {};
      for (const item of allItems) {
        categoryCounts[item.category] = (categoryCounts[item.category] ?? 0) + 1;
      }

      res.json({
        total: allItems.length,
        categoryCounts,
        items: filtered,
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/bengaluru (Bengaluru Tech Talks, Meetups, Hackathons, Grants + Live Bengaluru Startups & Funding)
  // ---------------------------------------------------------------------------
  app.get("/api/bengaluru", async (req, res, next) => {
    try {
      const type = typeof req.query.type === "string" ? req.query.type.trim() : "";
      const pricingType = typeof req.query.pricingType === "string" ? req.query.pricingType.trim() : "";
      const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";

      const allEvents = loadBengaluruEventsConfig(env.CONFIG_DIR);
      const events = allEvents.filter((ev) => {
        if (type && ev.type !== type) return false;
        if (pricingType && ev.pricingType !== pricingType) return false;
        if (search) {
          const hay = `${ev.name} ${ev.organizer} ${ev.area} ${ev.description} ${ev.pricingDetails} ${ev.tags.join(" ")}`.toLowerCase();
          return hay.includes(search);
        }
        return true;
      });

      const blrRegex = /(bengaluru|bangalore|karnataka)/i;
      const liveStories = await db
        .collection<StoryDocument>("items")
        .find({
          $or: [
            { regionTags: { $in: ["bengaluru", "karnataka"] } },
            { title: blrRegex },
            { summary: blrRegex },
          ],
        })
        .sort({ publishedAt: -1 })
        .limit(40)
        .toArray();

      const filteredLive = search
        ? liveStories.filter((s) =>
            `${s.title} ${s.summary} ${s.tags.join(" ")} ${s.sourceName}`.toLowerCase().includes(search)
          )
        : liveStories;

      res.json({
        events,
        liveStories: filteredLive,
        counts: {
          eventsTotal: allEvents.length,
          freeEvents: allEvents.filter((e) => e.pricingType === "free" || e.pricingType === "grant").length,
          liveBengaluruStories: filteredLive.length,
          fundingStories: filteredLive.filter((s) => s.category === "funding").length,
        },
        utcNow: nowUtc().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/jobs, GET /api/jobs/:id, POST /api/jobs/parse-resume, POST /api/jobs/tailor
  // (VTU & Bengaluru Genuine Real-Time Jobs Portal — Tech + Non-Tech)
  // ---------------------------------------------------------------------------
  app.get("/api/jobs", async (req, res, next) => {
    try {
      const refresh = req.query.refresh === "1" || req.query.refresh === "true";
      const employmentType =
        typeof req.query.employmentType === "string" ? req.query.employmentType.trim() : "";
      const categoryParam =
        typeof req.query.category === "string" ? req.query.category.trim() : "";
      const roleTrack = typeof req.query.roleTrack === "string" ? req.query.roleTrack.trim() : "";
      const domain = typeof req.query.domain === "string" ? req.query.domain.trim() : "";
      const company = typeof req.query.company === "string" ? req.query.company.trim() : "";
      const locationScope =
        typeof req.query.locationScope === "string" ? req.query.locationScope.trim() : "all";
      const listedPayOnly = req.query.listedPayOnly === "true" || req.query.listedPayOnly === "1";
      const sort = typeof req.query.sort === "string" ? req.query.sort.trim() : "match";
      const search = typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
      const fresherOnly = req.query.fresherOnly === "true" || req.query.fresherOnly === "1";
      const minStipendK = Math.max(0, Number(req.query.minStipendK ?? 10) || 10);
      const minCtcLpa = Math.max(0, Number(req.query.minCtcLpa ?? 5) || 5);
      const customSkillsRaw =
        typeof req.query.skills === "string" ? req.query.skills.trim() : "";
      const preferredCategoryRaw =
        typeof req.query.preferredCategory === "string" ? req.query.preferredCategory.trim() : "";
      const preferredTracksRaw =
        typeof req.query.preferredTracks === "string" ? req.query.preferredTracks.trim() : "";

      const data = await getLiveBengaluruStartupJobs(refresh);

      const preferredCategory: "all" | "tech" | "non-tech" =
        preferredCategoryRaw === "tech" || preferredCategoryRaw === "non-tech"
          ? preferredCategoryRaw
          : categoryParam === "tech" || categoryParam === "non-tech"
            ? (categoryParam as RoleCategory)
            : "all";

      let jobs = data.jobs;
      if (customSkillsRaw || preferredCategory !== "all" || preferredTracksRaw) {
        const customProfile: CandidateMatchInput = {
          skills: customSkillsRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 35),
          preferredCategory,
          preferredTracks: preferredTracksRaw
            ? (preferredTracksRaw.split(",").map((t) => t.trim()).filter(Boolean) as RoleTrack[])
            : undefined,
          preferInternshipsAndFresher: true,
        };
        jobs = jobs.map((job) => ({ ...job, ...scoreJobForProfile(job, customProfile) }));
      }

      const filtered = jobs.filter((job) => {
        if (job.employmentType === "internship" && job.minStipendK < minStipendK) return false;
        if (job.employmentType !== "internship" && job.minCtcLpa < minCtcLpa) return false;
        if (fresherOnly && job.employmentType === "experienced") return false;
        if (employmentType && job.employmentType !== employmentType) return false;
        if ((categoryParam === "tech" || categoryParam === "non-tech") && job.roleCategory !== categoryParam) {
          return false;
        }
        if (roleTrack && job.roleTrack !== roleTrack) return false;
        if (domain && job.companyDomain !== domain) return false;
        if (company && job.companyId !== company) return false;
        if (locationScope === "bengaluru" && !job.isBengaluru) return false;
        if (locationScope === "remote" && !job.isRemote) return false;
        if (listedPayOnly && job.compensationSource !== "listed") return false;
        if (search) {
          const hay = `${job.title} ${job.companyName} ${job.companySummary} ${job.location} ${job.department ?? ""} ${job.matchedSkills.join(" ")} ${job.tags.join(" ")}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      });

      if (sort === "newest") {
        filtered.sort((a, b) => {
          const ta = a.postedAt ? new Date(a.postedAt).getTime() : 0;
          const tb = b.postedAt ? new Date(b.postedAt).getTime() : 0;
          return tb - ta;
        });
      } else if (sort === "company") {
        filtered.sort((a, b) => a.companyName.localeCompare(b.companyName) || b.matchScore - a.matchScore);
      } else {
        filtered.sort((a, b) => {
          if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
          const ta = a.postedAt ? new Date(a.postedAt).getTime() : 0;
          const tb = b.postedAt ? new Date(b.postedAt).getTime() : 0;
          return tb - ta;
        });
      }

      res.json({
        jobs: filtered,
        startups: data.startups,
        discoveryPortals: data.discoveryPortals,
        counts: {
          totalLiveJobs: data.jobs.length,
          filteredJobs: filtered.length,
          techRoles: data.jobs.filter((j) => j.roleCategory === "tech").length,
          nonTechRoles: data.jobs.filter((j) => j.roleCategory === "non-tech").length,
          bengaluruRoles: data.jobs.filter((j) => j.isBengaluru).length,
          listedPayRoles: data.jobs.filter((j) => j.compensationSource === "listed").length,
          internships: data.jobs.filter((j) => j.employmentType === "internship").length,
          fresherRoles: data.jobs.filter((j) => j.employmentType === "fresher-fulltime").length,
          highMatch: filtered.filter((j) => j.matchScore >= 65).length,
          boardsChecked: data.boardsChecked,
          boardsWithOpenings: data.boardsWithOpenings,
        },
        thresholds: { minStipendK, minCtcLpa },
        fetchedAt: data.fetchedAt,
        utcNow: nowUtc().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/jobs/:id", async (req, res, next) => {
    try {
      const detail = await getLiveJobDetailById(req.params.id);
      if (!detail) {
        res.status(404).json({ error: "Job listing not found or expired from official ATS" });
        return;
      }
      res.json({ job: detail, utcNow: nowUtc().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    "/api/jobs/parse-resume",
    submissionLimiter,
    express.json({ limit: "5mb" }),
    async (req, res, next) => {
      try {
        const parsed = ParseResumeSchema.parse(req.body);
        const profile = await parseResumeInput(parsed);
        res.json({ ...profile, statelessPrivacyNote: "Parsed in RAM only; nothing stored on server." });
      } catch (err) {
        next(err);
      }
    }
  );

  app.post("/api/jobs/tailor", submissionLimiter, async (req, res, next) => {
    try {
      const parsed = TailorRequestSchema.parse(req.body);
      const tailored = await generateTailoredApplication(parsed);
      res.json(tailored);
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/sources/health
  // ---------------------------------------------------------------------------
  app.get("/api/sources/health", async (_req, res, next) => {
    try {
      const configured = loadSourcesConfig(env.CONFIG_DIR);
      const healthRows = await db
        .collection<SourceHealthDocument>("source_health")
        .find({})
        .toArray();
      const healthByName = new Map(healthRows.map((h) => [h.sourceName, h]));

      const sources = configured.map((src) => {
        const row = healthByName.get(src.name);
        return {
          sourceName: src.name,
          type: src.type,
          url: src.url,
          tier: src.tier,
          country: src.country,
          language: src.language,
          pollInterval: src.pollInterval,
          enabled: src.enabled,
          notes: src.notes ?? null,
          status: row?.status ?? "never_run",
          lastRunAt: row?.lastRunAt ?? null,
          lastSuccessAt: row?.lastSuccessAt ?? null,
          consecutiveFailures: row?.consecutiveFailures ?? 0,
          totalItemsIngested: row?.totalItemsIngested ?? 0,
          lastError: row?.lastError ?? null,
          lastHttpStatus: row?.lastHttpStatus ?? null,
          skippedReason: row?.skippedReason ?? null,
        };
      });

      const summary = {
        total: sources.length,
        enabled: sources.filter((s) => s.enabled).length,
        healthy: sources.filter((s) => s.status === "healthy").length,
        degradedOrFailing: sources.filter((s) => s.status === "degraded" || s.status === "failing").length,
        skippedTosOrRobots: sources.filter((s) => s.status === "skipped_tos_or_robots").length,
      };

      res.json({ summary, sources, utcNow: nowUtc().toISOString() });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/worker/status & POST /api/sync (Live 24/7 Worker Status + Manual Sync Now)
  // ---------------------------------------------------------------------------
  async function getWorkerStatusPayload() {
    const now = nowUtc();
    const doc = await db.collection("worker_status").findOne({ _id: "main" as unknown as never });
    const lastHeartbeat = doc?.lastHeartbeatAt ? new Date(doc.lastHeartbeatAt as Date) : null;
    const online = IS_VERCEL
      ? true
      : Boolean(lastHeartbeat && now.getTime() - lastHeartbeat.getTime() < 45_000);
    const pendingSync = await db.collection("sync_requests").countDocuments({ status: "pending" });

    return {
      online,
      status: cloudSyncInFlight
        ? "polling"
        : online
          ? ((doc?.status as string) ?? "idle")
          : "offline",
      currentTier: cloudSyncInFlight
        ? cloudSyncTier
        : online
          ? ((doc?.currentTier as string | null) ?? null)
          : null,
      lastHeartbeatAt: lastHeartbeat ? lastHeartbeat.toISOString() : (IS_VERCEL ? now.toISOString() : null),
      lastSyncAt: doc?.lastSyncAt ? new Date(doc.lastSyncAt as Date).toISOString() : null,
      lastSyncTier: (doc?.lastSyncTier as string | null) ?? null,
      startedAt: doc?.startedAt ? new Date(doc.startedAt as Date).toISOString() : null,
      schedules: (doc?.schedules as Record<string, string> | undefined) ?? (
        IS_VERCEL
          ? {
              hot: "Hourly (Vercel Schedule) + On-Demand Sync",
              normal: "Hourly (Vercel Schedule)",
              slow: "On-Demand (tier=all)",
            }
          : {
              hot: "*/10 * * * *",
              normal: "*/30 * * * *",
              slow: "0 */6 * * *",
            }
      ),
      pendingSyncCount: pendingSync,
      utcNow: now.toISOString(),
    };
  }

  app.get("/api/worker/status", async (_req, res, next) => {
    try {
      res.json(await getWorkerStatusPayload());
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/sync", submissionLimiter, async (req, res, next) => {
    try {
      const rawTier = typeof req.body?.tier === "string" ? req.body.tier : "hot";
      const tier = rawTier === "all" ? "all" : PollIntervalSchema.parse(rawTier);

      if (IS_VERCEL) {
        const result = await runCloudSyncNow(db, tier);
        res.status(200).json({
          queued: false,
          synced: !result.skipped,
          tier: result.tier,
          itemsCount: result.itemsCount,
          workerOnline: true,
          message: result.skipped
            ? `A cloud sync (${result.tier}) is already running.`
            : `Live cloud sync (${result.tier}) finished! ${result.itemsCount} stories in hub.`,
        });
        return;
      }

      const now = nowUtc();
      const existingPending = await db.collection("sync_requests").findOne({ status: "pending" });
      if (!existingPending) {
        await db.collection("sync_requests").insertOne({
          tier,
          status: "pending",
          requestedAt: now,
        });
        await flushCloudDb();
      }

      const worker = await getWorkerStatusPayload();
      res.status(202).json({
        queued: true,
        tier,
        workerOnline: worker.online,
        message: worker.online
          ? `Live sync (${tier}) queued — worker will pick it up within 3 seconds.`
          : "Sync queued. Start the background worker (`pnpm dev:worker`) so it executes automatically.",
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET & POST /api/cron/poll (Authenticated scheduled cloud sync endpoint)
  // ---------------------------------------------------------------------------
  const handleCronPoll = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (env.CRON_SECRET) {
        const authHeader = req.headers.authorization || "";
        if (authHeader !== `Bearer ${env.CRON_SECRET}`) {
          res.status(401).json({ error: "Unauthorized" });
          return;
        }
      }
      const rawTier =
        typeof req.query.tier === "string"
          ? req.query.tier
          : typeof req.body?.tier === "string"
            ? req.body.tier
            : "all";
      const tier = rawTier === "all" ? "all" : PollIntervalSchema.parse(rawTier);
      await reloadCloudDbIfStale(true);
      const result = await runCloudSyncNow(db, tier);
      res.json({
        ok: true,
        ...result,
        database: getDbBackendName(),
        utcNow: nowUtc().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };
  app.get("/api/cron/poll", handleCronPoll);
  app.post("/api/cron/poll", handleCronPoll);

  // ---------------------------------------------------------------------------
  // GET /api/stats
  // ---------------------------------------------------------------------------
  app.get("/api/stats", async (_req, res, next) => {
    try {
      const now = nowUtc();
      const dayAgo = new Date(now.getTime() - 24 * 3_600_000);
      const itemsCol = db.collection<StoryDocument>("items");

      const [
        totalItems,
        aiCount,
        startupsCount,
        aiStartupsCount,
        indiaCount,
        breakingCount,
        last24hCount,
        auditDroppedCount,
        discoveredEntitiesCount,
        latestTrend,
        todayBudget,
        workerStatus,
      ] = await Promise.all([
        itemsCol.countDocuments({}),
        itemsCol.countDocuments({ section: "ai" }),
        itemsCol.countDocuments({ section: "startups" }),
        itemsCol.countDocuments({ section: "startups", isAiStartup: true }),
        itemsCol.countDocuments({ $or: [{ tier: 1 }, { indiaRelevance: { $gte: 2 } }] }),
        itemsCol.countDocuments({ isBreaking: true, publishedAt: { $gte: new Date(now.getTime() - 72 * 3_600_000) } }),
        itemsCol.countDocuments({ publishedAt: { $gte: dayAgo } }),
        db.collection("audit_items").countDocuments({}),
        db.collection("entities").countDocuments({ status: "discovered" }),
        db.collection("trends").find({}).sort({ weekStartUtc: -1 }).limit(1).next(),
        db.collection("llm_budget_daily").findOne({ dateUtc: utcDateKey(now) }),
        getWorkerStatusPayload(),
      ]);

      res.json({
        counts: {
          totalItems,
          aiCount,
          startupsCount,
          aiStartupsCount,
          indiaCount,
          breakingCount,
          last24hCount,
          auditDroppedCount,
          discoveredEntitiesCount,
        },
        trends: latestTrend ?? {
          mostMentionedEntities: [],
          indiaTopEntities: [],
          risingTopics: [],
        },
        llmBudget: {
          dateUtc: utcDateKey(now),
          spentUsd: todayBudget?.estimatedUsd ?? 0,
          capUsd: env.DAILY_LLM_BUDGET_USD,
          callCount: todayBudget?.callCount ?? 0,
          capReached: Boolean(todayBudget?.capReached),
        },
        llmProvider: (() => {
          if (env.LLM_PROVIDER === "gemini" || (env.LLM_PROVIDER === "auto" && env.GEMINI_API_KEY)) {
            return {
              provider: env.GEMINI_API_KEY ? "gemini" : "heuristic",
              cheapModel: env.GEMINI_CHEAP_MODEL,
              smartModel: env.GEMINI_SMART_MODEL,
            };
          }
          if (env.LLM_PROVIDER === "anthropic" || (env.LLM_PROVIDER === "auto" && env.ANTHROPIC_API_KEY)) {
            return {
              provider: env.ANTHROPIC_API_KEY ? "anthropic" : "heuristic",
              cheapModel: env.CHEAP_MODEL,
              smartModel: env.SMART_MODEL,
            };
          }
          if (env.OPENAI_API_KEY) {
            return {
              provider: "openai-compatible",
              cheapModel: env.OPENAI_CHEAP_MODEL || env.CHEAP_MODEL,
              smartModel: env.SMART_MODEL,
            };
          }
          return { provider: "heuristic", cheapModel: "local-rules", smartModel: "local-rules" };
        })(),
        worker: workerStatus,
        utcNow: now.toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // Custom Keyword Watchlist CRUD (/api/watchlist)
  // ---------------------------------------------------------------------------
  app.get("/api/watchlist", async (_req, res, next) => {
    try {
      const items = await db
        .collection<WatchlistDocument>("watchlist")
        .find({})
        .sort({ createdAt: -1 })
        .toArray();
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/watchlist", submissionLimiter, async (req, res, next) => {
    try {
      const body = WatchlistBodySchema.parse(req.body);
      const col = db.collection<WatchlistDocument>("watchlist");
      const existing = await col.findOne({
        keyword: new RegExp(`^${body.keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      });
      if (existing) {
        res.status(200).json({ item: existing, duplicate: true });
        return;
      }
      const doc: WatchlistDocument = {
        id: crypto.randomUUID().slice(0, 12),
        keyword: body.keyword,
        section: body.section ?? null,
        createdAt: nowUtc(),
      };
      await col.insertOne(doc);
      await flushCloudDb();
      res.status(201).json({ item: doc });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/api/watchlist/:id", async (req, res, next) => {
    try {
      const col = db.collection<WatchlistDocument>("watchlist");
      const existing = await col.findOne({ id: req.params.id });
      if (!existing) {
        res.status(404).json({ error: "Watchlist keyword not found" });
        return;
      }
      // Support both real MongoDB deleteOne and local-file-db removal cleanly
      const anyCol = col as unknown as {
        deleteOne?: (f: Record<string, unknown>) => Promise<unknown>;
      };
      if (typeof anyCol.deleteOne === "function") {
        await anyCol.deleteOne({ id: req.params.id });
      }
      await flushCloudDb();
      res.json({ deleted: true, id: req.params.id });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // Public RSS 2.0 (/api/feed.rss) & JSON Feed 1.1 (/api/feed.json) Output
  // ---------------------------------------------------------------------------
  function escapeXml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  async function queryPublicFeedItems(req: Request) {
    const q = ItemsQuerySchema.parse({ ...req.query, limit: req.query.limit ?? "40" });
    const now = nowUtc();
    const filter: Filter<StoryDocument> = {};
    if (q.section) filter.section = q.section;
    if (q.category) filter.category = q.category;
    if (q.country) filter.country = q.country.toUpperCase();
    if (q.minScore) filter.relevanceScore = { $gte: q.minScore };
    if (q.search) {
      const rx = new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ title: rx }, { summary: rx }, { tags: rx }];
    }
    const candidates = await db
      .collection<StoryDocument>("items")
      .find(filter)
      .sort({ publishedAt: -1 })
      .limit(150)
      .toArray();
    const ranked = candidates
      .map((item) => ({
        item,
        rank: computeRankingScore({
          relevanceScore: item.relevanceScore,
          tier: item.tier,
          indiaRelevance: item.indiaRelevance,
          publishedAt: new Date(item.publishedAt),
          mode: q.mode,
          now,
        }),
      }))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, q.limit)
      .map((x) => x.item);
    return { q, items: ranked, now };
  }

  app.get("/api/feed.rss", async (req, res, next) => {
    try {
      const { q, items, now } = await queryPublicFeedItems(req);
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const selfUrl = `${baseUrl}${req.originalUrl}`;
      const firstOrigin = env.CORS_ORIGIN.split(",")[0]?.trim();
      const homeUrl = firstOrigin && firstOrigin !== "*" ? firstOrigin : baseUrl;
      const title = `PulseAI Hub — ${q.section ? q.section.toUpperCase() : "AI & Startups"} (${q.mode === "india" ? "India First" : "Global"})`;

      const xmlItems = items
        .map((item) => {
          const officialNote = item.officialLinks?.officialUrl
            ? ` | Official: ${item.officialLinks.officialUrl}`
            : "";
          const desc = `${item.summary} [Score ${item.relevanceScore}/10 • ${item.sourceName}${officialNote}]`;
          return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.url)}</link>
      <guid isPermaLink="false">${escapeXml(item.id)}</guid>
      <pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate>
      <category>${escapeXml(item.category)}</category>
      <description>${escapeXml(desc)}</description>
    </item>`;
        })
        .join("\n");

      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(title)}</title>
    <link>${escapeXml(homeUrl)}</link>
    <description>Automated India-first AI &amp; Startups intelligence feed from PulseAI Hub.</description>
    <language>en</language>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
${xmlItems}
  </channel>
</rss>`;

      res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
      res.send(xml);
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/feed.json", async (req, res, next) => {
    try {
      const { q, items } = await queryPublicFeedItems(req);
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const firstOrigin = env.CORS_ORIGIN.split(",")[0]?.trim();
      const homeUrl = firstOrigin && firstOrigin !== "*" ? firstOrigin : baseUrl;
      res.setHeader("Content-Type", "application/feed+json; charset=utf-8");
      res.json({
        version: "https://jsonfeed.org/version/1.1",
        title: `PulseAI Hub — ${q.section ? q.section.toUpperCase() : "AI & Startups"} (${q.mode === "india" ? "India First" : "Global"})`,
        home_page_url: homeUrl,
        feed_url: `${baseUrl}${req.originalUrl}`,
        items: items.map((item) => ({
          id: item.id,
          url: item.url,
          external_url: item.officialLinks?.officialUrl ?? undefined,
          title: item.title,
          content_text: item.summary,
          date_published: new Date(item.publishedAt).toISOString(),
          tags: item.tags,
          authors: [{ name: item.sourceName }],
          _pulseai: {
            section: item.section,
            category: item.category,
            country: item.country,
            tier: item.tier,
            relevanceScore: item.relevanceScore,
            pricingSummary: item.pricingSummary ?? null,
          },
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // POST /api/submissions (Manual link curation — legal alternative to scraping social)
  // ---------------------------------------------------------------------------
  app.post("/api/submissions", submissionLimiter, async (req, res, next) => {
    try {
      const body = SubmissionBodySchema.parse(req.body);
      const canonicalUrl = canonicalizeUrl(body.url);
      const now = nowUtc();

      const record = {
        url: body.url,
        canonicalUrl,
        title: body.title ?? null,
        note: body.note ?? null,
        sectionHint: body.sectionHint ?? null,
        status: "pending" as const,
        submittedAt: now,
      };

      const result = await db.collection("submissions").insertOne(record);
      if (IS_VERCEL) {
        try {
          await processPendingSubmissions(db, loadEntitiesConfig(env.CONFIG_DIR));
        } catch (subErr) {
          logger.warn({ err: subErr }, "Inline submission processing failed; left pending");
        }
      }
      await flushCloudDb();
      res.status(201).json({
        submission: { id: String(result.insertedId), ...record },
        message: IS_VERCEL
          ? "Link enriched & published to PulseAI Hub!"
          : "Link queued — the live worker will enrich & publish it within seconds!",
      });
    } catch (err) {
      next(err);
    }
  });

  // ---------------------------------------------------------------------------
  // GET /api/stream (Server-Sent Events for live "N new updates" banner)
  // ---------------------------------------------------------------------------
  app.get("/api/stream", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const now = nowUtc();

    // On Vercel serverless, use short-lived SSE polling with EventSource `retry: 30000`
    // and `Last-Event-ID` instead of holding a function open for 300s per idle tab.
    if (IS_VERCEL) {
      res.write(`retry: 30000\n`);
      const lastIdHeader = req.headers["last-event-id"];
      const lastEventId = typeof lastIdHeader === "string" ? lastIdHeader : "";
      const since = lastEventId ? new Date(lastEventId) : null;

      res.write(`id: ${now.toISOString()}\nevent: connected\ndata: ${JSON.stringify({ utcNow: now.toISOString() })}\n\n`);

      if (since && !Number.isNaN(since.getTime())) {
        try {
          const fresh = await db
            .collection<StoryDocument>("items")
            .find({ createdAt: { $gt: since } })
            .sort({ createdAt: -1 })
            .limit(20)
            .toArray();
          if (fresh.length > 0) {
            res.write(
              `id: ${now.toISOString()}\nevent: new_items\ndata: ${JSON.stringify({
                count: fresh.length,
                items: fresh,
              })}\n\n`
            );
            const breaking = fresh.filter((i) => i.isBreaking);
            if (breaking.length > 0) {
              res.write(
                `id: ${now.toISOString()}\nevent: breaking_item\ndata: ${JSON.stringify({ items: breaking })}\n\n`
              );
            }
          }
        } catch (err) {
          logger.warn({ err }, "Serverless SSE delta check error");
        }
      }

      res.end();
      return;
    }

    let lastChecked = now;
    res.write(`event: connected\ndata: ${JSON.stringify({ utcNow: lastChecked.toISOString() })}\n\n`);

    const pollInterval = setInterval(async () => {
      try {
        const fresh = await db
          .collection<StoryDocument>("items")
          .find({ createdAt: { $gt: lastChecked } })
          .sort({ createdAt: -1 })
          .limit(20)
          .toArray();

        if (fresh.length > 0) {
          lastChecked = new Date(
            Math.max(...fresh.map((item) => new Date(item.createdAt).getTime()))
          );
          res.write(
            `event: new_items\ndata: ${JSON.stringify({
              count: fresh.length,
              items: fresh,
            })}\n\n`
          );

          const breaking = fresh.filter((i) => i.isBreaking);
          if (breaking.length > 0) {
            res.write(
              `event: breaking_item\ndata: ${JSON.stringify({ items: breaking })}\n\n`
            );
          }
        }
      } catch (err) {
        logger.warn({ err }, "SSE poll tick error");
      }
    }, 5000);

    const heartbeat = setInterval(() => {
      res.write(`: heartbeat ${nowUtc().toISOString()}\n\n`);
    }, 25_000);

    req.on("close", () => {
      clearInterval(pollInterval);
      clearInterval(heartbeat);
    });
  });

  // 404 fallback
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Centralized error handler (clean zod 400 responses, never leak stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: "Validation error",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
      return;
    }
    logger.error({ err }, "Unhandled API error");
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

// Lazy-initialized Express app default export for Vercel Express Functions
let lazyVercelAppPromise: Promise<express.Express> | null = null;

function getLazyVercelApp(): Promise<express.Express> {
  if (!lazyVercelAppPromise) {
    lazyVercelAppPromise = (async () => {
      const { db } = await connectMongo(env.MONGODB_URI);
      await ensureIndexes(db);
      return createApp(db);
    })().catch((err) => {
      lazyVercelAppPromise = null;
      throw err;
    });
  }
  return lazyVercelAppPromise;
}

const vercelApp: express.Express = express();
vercelApp.use((req, res, next) => {
  getLazyVercelApp()
    .then((inner) => inner(req, res, next))
    .catch(next);
});

export default vercelApp;
