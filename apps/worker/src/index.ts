import cron from "node-cron";
import type { Db } from "mongodb";
import {
  closeMongo,
  connectMongo,
  ensureIndexes,
  flushLocalFileDbs,
  loadEntitiesConfig,
  nowUtc,
  type PollInterval,
} from "@pulseai/shared";
import { env } from "./env.js";
import { logger } from "./logger.js";
import { runPollTier } from "./jobs/poll.js";
import { runDailyDigest, runWeeklySummary } from "./jobs/digest.js";
import { computeWeeklyTrends } from "./jobs/trends.js";
import { processPendingSubmissions } from "./pipeline/ingest.js";

let pollInFlight = false;
let currentPollTier: PollInterval | "all" | null = null;
const startedAt = nowUtc();

async function writeWorkerStatus(
  db: Db,
  extra: Partial<{
    status: "idle" | "polling";
    currentTier: PollInterval | "all" | null;
    lastSyncAt: Date;
    lastSyncTier: PollInterval | "all";
    lastError: string | null;
  }> = {}
): Promise<void> {
  try {
    await db.collection("worker_status").updateOne(
      { _id: "main" as unknown as never },
      {
        $set: {
          status: extra.status ?? (pollInFlight ? "polling" : "idle"),
          currentTier: extra.currentTier !== undefined ? extra.currentTier : currentPollTier,
          lastHeartbeatAt: nowUtc(),
          startedAt,
          schedules: {
            hot: env.POLL_CRON_HOT,
            normal: env.POLL_CRON_NORMAL,
            slow: env.POLL_CRON_SLOW,
            dailyDigest: `${env.DAILY_DIGEST_CRON} (${env.DIGEST_TIMEZONE})`,
            weeklyDigest: `${env.WEEKLY_DIGEST_CRON} (${env.DIGEST_TIMEZONE})`,
          },
          ...(extra.lastSyncAt ? { lastSyncAt: extra.lastSyncAt } : {}),
          ...(extra.lastSyncTier ? { lastSyncTier: extra.lastSyncTier } : {}),
          ...(extra.lastError !== undefined ? { lastError: extra.lastError } : {}),
        },
      },
      { upsert: true }
    );
    flushLocalFileDbs();
  } catch (err) {
    logger.warn({ err }, "Failed updating worker_status heartbeat");
  }
}

async function executePollSafely(db: Db, tier: PollInterval | "all", reason: string): Promise<void> {
  if (pollInFlight) {
    logger.info({ tier, reason, activeTier: currentPollTier }, "Skipping overlapping poll; another sync is active");
    return;
  }
  pollInFlight = true;
  currentPollTier = tier;
  await writeWorkerStatus(db, { status: "polling", currentTier: tier, lastError: null });

  try {
    await runPollTier(db, tier);
    await computeWeeklyTrends(db);
    await writeWorkerStatus(db, {
      status: "idle",
      currentTier: null,
      lastSyncAt: nowUtc(),
      lastSyncTier: tier,
      lastError: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err: message, tier, reason }, "Poll execution error");
    await writeWorkerStatus(db, { status: "idle", currentTier: null, lastError: message });
  } finally {
    pollInFlight = false;
    currentPollTier = null;
    flushLocalFileDbs();
  }
}

async function checkManualSyncRequests(db: Db): Promise<void> {
  if (pollInFlight) return;
  try {
    // Immediately process any user-submitted links (within 3s!)
    const pendingSubs = await db.collection("submissions").countDocuments({ status: "pending" });
    if (pendingSubs > 0) {
      const tracked = loadEntitiesConfig(env.CONFIG_DIR);
      const count = await processPendingSubmissions(db, tracked);
      if (count > 0) {
        flushLocalFileDbs();
        logger.info({ processedSubmissions: count }, "Instantly published manual submissions");
      }
    }

    const col = db.collection<{
      _id: unknown;
      tier: PollInterval | "all";
      status: "pending" | "running" | "done";
      requestedAt: Date;
      finishedAt?: Date;
    }>("sync_requests");
    const pending = await col.findOne({ status: "pending" });
    if (!pending) return;

    await col.updateOne({ _id: pending._id }, { $set: { status: "running" } });
    flushLocalFileDbs();
    logger.info({ tier: pending.tier }, "Processing manual Sync Now request from UI/API");
    await executePollSafely(db, pending.tier, "manual-sync");
    await col.updateOne(
      { _id: pending._id },
      { $set: { status: "done", finishedAt: nowUtc() } }
    );
    flushLocalFileDbs();
  } catch (err) {
    logger.warn({ err }, "Error checking sync_requests");
  }
}

async function startWorker(): Promise<void> {
  const { db } = await connectMongo(env.MONGODB_URI);
  await ensureIndexes(db);

  logger.info(
    {
      hot: env.POLL_CRON_HOT,
      normal: env.POLL_CRON_NORMAL,
      slow: env.POLL_CRON_SLOW,
      dailyDigest: `${env.DAILY_DIGEST_CRON} (${env.DIGEST_TIMEZONE})`,
      weeklyDigest: `${env.WEEKLY_DIGEST_CRON} (${env.DIGEST_TIMEZONE})`,
    },
    "PulseAI Hub 24/7 worker starting tiered scheduler"
  );

  await writeWorkerStatus(db, { status: "idle", currentTier: null });

  // Heartbeat every 15s + watch manual Sync Now requests every 3s
  const heartbeatTimer = setInterval(() => {
    void writeWorkerStatus(db);
  }, 15_000);

  const syncWatcherTimer = setInterval(() => {
    void checkManualSyncRequests(db);
  }, 3_000);

  // Full startup sweep: run hot immediately, then backfill normal + slow so ZERO sources sit in never_run
  void (async () => {
    await executePollSafely(db, "hot", "startup-hot");
    await executePollSafely(db, "normal", "startup-normal");
    await executePollSafely(db, "slow", "startup-slow");
  })();

  // Continuous 24/7 tiered polling schedules
  cron.schedule(env.POLL_CRON_HOT, () => {
    void executePollSafely(db, "hot", "cron-hot");
  });

  cron.schedule(env.POLL_CRON_NORMAL, () => {
    void executePollSafely(db, "normal", "cron-normal");
  });

  cron.schedule(env.POLL_CRON_SLOW, () => {
    void executePollSafely(db, "slow", "cron-slow");
  });

  // Daily digest at 08:00 Asia/Kolkata (IST)
  cron.schedule(
    env.DAILY_DIGEST_CRON,
    () => {
      runDailyDigest(db).catch((err) => logger.error({ err }, "Daily digest error"));
    },
    { timezone: env.DIGEST_TIMEZONE }
  );

  // Sunday weekly summary & trend computation
  cron.schedule(
    env.WEEKLY_DIGEST_CRON,
    () => {
      runWeeklySummary(db).catch((err) => logger.error({ err }, "Weekly summary error"));
    },
    { timezone: env.DIGEST_TIMEZONE }
  );

  const shutdown = async () => {
    logger.info("Shutting down PulseAI Hub worker");
    clearInterval(heartbeatTimer);
    clearInterval(syncWatcherTimer);
    await closeMongo();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startWorker().catch((err) => {
  logger.error({ err }, "Worker startup failed");
  process.exit(1);
});
