import type { Db } from "mongodb";
import {
  computeFetchSince,
  flushLocalFileDbs,
  loadEntitiesConfig,
  loadSourcesConfig,
  nowUtc,
  type PollInterval,
  type SourceConfig,
  type SourceHealthDocument,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { getFetcherForType } from "../fetchers/registry.js";
import {
  ingestRawItems,
  processPendingSubmissions,
  syncTrackedEntitiesFromConfig,
} from "../pipeline/ingest.js";

async function pollSingleSource(
  db: Db,
  source: SourceConfig,
  trackedEntities: ReturnType<typeof loadEntitiesConfig>
): Promise<void> {
  const healthCol = db.collection<SourceHealthDocument>("source_health");
  const existingHealth = await healthCol.findOne({ sourceName: source.name });
  const now = nowUtc();

  const fetcher = getFetcherForType(source.type);
  if (!fetcher) {
    logger.warn({ source: source.name, type: source.type }, "No fetcher registered for source type");
    return;
  }

  // First run: backfill last 30 days (configurable). Subsequent runs: since lastSuccessAt.
  const since = computeFetchSince(existingHealth?.lastSuccessAt, env.FIRST_RUN_BACKFILL_DAYS, 5, now);

  try {
    const fetchResult = await fetcher.fetch(source, {
      db,
      since,
      etag: existingHealth?.etag ?? null,
      lastModified: existingHealth?.lastModified ?? null,
    });

    if (fetchResult.skippedReason) {
      await healthCol.updateOne(
        { sourceName: source.name },
        {
          $set: {
            sourceName: source.name,
            type: source.type,
            url: source.url,
            tier: source.tier,
            country: source.country,
            language: source.language,
            pollInterval: source.pollInterval,
            enabled: source.enabled,
            status: "skipped_tos_or_robots",
            lastRunAt: now,
            lastHttpStatus: fetchResult.httpStatus,
            skippedReason: fetchResult.skippedReason,
            updatedAt: now,
          },
          $setOnInsert: {
            etag: null,
            lastModified: null,
            lastSuccessAt: null,
            consecutiveFailures: 0,
            totalItemsIngested: 0,
            lastError: null,
          },
        },
        { upsert: true }
      );
      logger.info({ source: source.name, reason: fetchResult.skippedReason }, "Source skipped cleanly");
      return;
    }

    const itemsToIngest = process.env.VERCEL
      ? fetchResult.items.slice(0, 12)
      : fetchResult.items;
    const ingestStats = fetchResult.notModified
      ? { fetched: 0, cachedSkipped: 0, mergedDuplicates: 0, published: 0, droppedAudit: 0, errors: 0 }
      : await ingestRawItems(db, itemsToIngest, source, trackedEntities);

    await healthCol.updateOne(
      { sourceName: source.name },
      {
        $set: {
          sourceName: source.name,
          type: source.type,
          url: source.url,
          tier: source.tier,
          country: source.country,
          language: source.language,
          pollInterval: source.pollInterval,
          enabled: source.enabled,
          status: "healthy",
          etag: fetchResult.etag,
          lastModified: fetchResult.lastModified,
          lastRunAt: now,
          lastSuccessAt: now,
          consecutiveFailures: 0,
          lastError: null,
          lastHttpStatus: fetchResult.httpStatus,
          skippedReason: null,
          updatedAt: now,
        },
        $inc: {
          totalItemsIngested: ingestStats.published,
        },
      },
      { upsert: true }
    );

    logger.info(
      { source: source.name, notModified: Boolean(fetchResult.notModified), ...ingestStats },
      "Source poll finished"
    );
  } catch (err) {
    // Fault isolation: a failing source must NEVER stop the pipeline
    const message = err instanceof Error ? err.message : String(err);
    const nextFailures = (existingHealth?.consecutiveFailures ?? 0) + 1;
    await healthCol.updateOne(
      { sourceName: source.name },
      {
        $set: {
          sourceName: source.name,
          type: source.type,
          url: source.url,
          tier: source.tier,
          country: source.country,
          language: source.language,
          pollInterval: source.pollInterval,
          enabled: source.enabled,
          status: nextFailures >= 3 ? "failing" : "degraded",
          lastRunAt: now,
          consecutiveFailures: nextFailures,
          lastError: message.slice(0, 500),
          updatedAt: now,
        },
        $setOnInsert: {
          etag: null,
          lastModified: null,
          lastSuccessAt: null,
          totalItemsIngested: 0,
          lastHttpStatus: null,
          skippedReason: null,
        },
      },
      { upsert: true }
    );
    logger.error({ source: source.name, err: message, consecutiveFailures: nextFailures }, "Source poll failed (isolated)");
  }
}

export async function runPollTier(db: Db, tier: PollInterval | "all"): Promise<void> {
  const sources = loadSourcesConfig(env.CONFIG_DIR);
  const trackedEntities = loadEntitiesConfig(env.CONFIG_DIR);
  await syncTrackedEntitiesFromConfig(db, trackedEntities);

  // Sync disabled/unrun source metadata into source_health so the Health page lists every YAML source
  const now = nowUtc();
  for (const s of sources) {
    await db.collection<SourceHealthDocument>("source_health").updateOne(
      { sourceName: s.name },
      {
        $set: {
          type: s.type,
          url: s.url,
          tier: s.tier,
          country: s.country,
          language: s.language,
          pollInterval: s.pollInterval,
          enabled: s.enabled,
        },
        $setOnInsert: {
          sourceName: s.name,
          status: "never_run",
          etag: null,
          lastModified: null,
          lastRunAt: null,
          lastSuccessAt: null,
          consecutiveFailures: 0,
          totalItemsIngested: 0,
          lastError: null,
          lastHttpStatus: null,
          skippedReason: null,
          updatedAt: now,
        },
      },
      { upsert: true }
    );
  }

  const activeSources = sources.filter(
    (s) => s.enabled && (tier === "all" || s.pollInterval === tier)
  );

  logger.info({ tier, count: activeSources.length }, "Starting poll batch");

  // Process with bounded concurrency (4 sources at a time) so we stay polite and resilient
  const concurrency = 4;
  for (let i = 0; i < activeSources.length; i += concurrency) {
    const batch = activeSources.slice(i, i + concurrency);
    await Promise.allSettled(batch.map((source) => pollSingleSource(db, source, trackedEntities)));
  }

  // Also drain any manually submitted links
  const subCount = await processPendingSubmissions(db, trackedEntities);
  if (subCount > 0) {
    logger.info({ processedSubmissions: subCount }, "Processed manual link submissions");
  }

  // Flush local file store immediately so the API & SSE stream pick up fresh items right away
  flushLocalFileDbs();
}
