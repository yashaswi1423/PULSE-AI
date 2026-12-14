import { closeMongo, connectMongo, ensureIndexes } from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { runDailyDigest, runWeeklySummary } from "../jobs/digest.js";

async function main(): Promise<void> {
  const mode = process.argv[2] ?? "daily";
  const { db } = await connectMongo(env.MONGODB_URI);
  await ensureIndexes(db);
  if (mode === "weekly") {
    await runWeeklySummary(db);
  } else {
    await runDailyDigest(db);
  }
  await closeMongo();
}

main().catch((err) => {
  logger.error({ err }, "Digest CLI failed");
  process.exit(1);
});
