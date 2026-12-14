import { closeMongo, connectMongo, ensureIndexes, type PollInterval } from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { runPollTier } from "../jobs/poll.js";
import { computeWeeklyTrends } from "../jobs/trends.js";

async function main(): Promise<void> {
  const tierArg = process.argv.find((a) => a.startsWith("--tier="))?.split("=")[1] ?? "all";
  const tier = (["hot", "normal", "slow", "all"].includes(tierArg) ? tierArg : "all") as
    | PollInterval
    | "all";

  const { db } = await connectMongo(env.MONGODB_URI);
  await ensureIndexes(db);
  await runPollTier(db, tier);
  await computeWeeklyTrends(db);
  logger.info({ tier }, "One-shot poll completed");
  await closeMongo();
}

main().catch((err) => {
  logger.error({ err }, "One-shot poll crashed");
  process.exit(1);
});
