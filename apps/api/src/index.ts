import { closeMongo, connectMongo, ensureIndexes } from "@pulseai/shared";
import { createApp } from "./app.js";
import { env } from "./env.js";
import { logger } from "./logger.js";

async function startServer(): Promise<void> {
  const { db } = await connectMongo(env.MONGODB_URI);
  await ensureIndexes(db);

  const app = createApp(db);
  const port = env.PORT ?? env.API_PORT;
  const server = app.listen(port, "0.0.0.0", () => {
    logger.info({ port }, "PulseAI Hub API listening");
  });

  const shutdown = async () => {
    logger.info("Shutting down PulseAI Hub API");
    server.close();
    await closeMongo();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((err) => {
  logger.error({ err }, "API failed to start");
  process.exit(1);
});
