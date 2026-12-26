import express from "express";
import { connectMongo, ensureIndexes } from "@pulseai/shared";
import { createApp } from "./app.js";
import { env } from "./env.js";

let innerAppPromise: Promise<express.Express> | null = null;

function getInnerApp(): Promise<express.Express> {
  if (!innerAppPromise) {
    innerAppPromise = (async () => {
      const { db } = await connectMongo(env.MONGODB_URI);
      await ensureIndexes(db);
      return createApp(db);
    })().catch((err) => {
      innerAppPromise = null;
      throw err;
    });
  }
  return innerAppPromise;
}

const app: express.Express = express();
app.use((req, res, next) => {
  getInnerApp()
    .then((inner) => inner(req, res, next))
    .catch(next);
});

export default app;
