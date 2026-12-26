import path from "node:path";
import { MongoClient, type Db } from "mongodb";
import { resolveConfigDir } from "./config.js";
import { createLocalFileDb, flushLocalFileDbs } from "./local-db.js";
import {
  createVercelBlobDb,
  flushVercelBlobDb,
  reloadVercelBlobDbIfStale,
} from "./blob-db.js";

export type DbBackendKind = "mongodb" | "vercel-blob" | "local-file-dev";

let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;
let activeBackend: DbBackendKind = "mongodb";

export function isUsingLocalFileDb(): boolean {
  return activeBackend === "local-file-dev";
}

export function isUsingBlobDb(): boolean {
  return activeBackend === "vercel-blob";
}

export function getDbBackendName(): DbBackendKind {
  return activeBackend;
}

function hasBlobStorageCredentials(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

function isLocalhostMongoUri(uri: string): boolean {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(uri.trim());
}

export async function connectMongo(uri?: string): Promise<{ client: MongoClient | null; db: Db }> {
  if (cachedDb) {
    return { client: cachedClient, db: cachedDb };
  }

  const rawUri = (uri ?? process.env.MONGODB_URI ?? "").trim();
  const onVercel = Boolean(process.env.VERCEL);

  // On Vercel without an external MongoDB URI, go straight to Vercel Blob cloud storage
  // instead of waiting on an unreachable localhost MongoDB timeout.
  if (hasBlobStorageCredentials() && (!rawUri || (onVercel && isLocalhostMongoUri(rawUri)))) {
    const db = await createVercelBlobDb();
    cachedClient = null;
    cachedDb = db;
    activeBackend = "vercel-blob";
    return { client: null, db };
  }

  const mongoUri = rawUri || "mongodb://localhost:27017/pulseai_hub";
  const allowLocalFallback =
    process.env.ALLOW_LOCAL_FILE_DB === "true" ||
    (process.env.NODE_ENV !== "production" && process.env.ALLOW_LOCAL_FILE_DB !== "false");

  try {
    // Serverless (Vercel Fluid Compute): keep a small pool per function instance and release
    // idle connections quickly so we stay well below Atlas M0 connection limits.
    // Long-running Node server: keep a moderate pool (20) for concurrent requests.
    const client = new MongoClient(
      mongoUri,
      onVercel
        ? {
            maxPoolSize: 5,
            minPoolSize: 0,
            maxIdleTimeMS: 20_000,
            connectTimeoutMS: 10_000,
            socketTimeoutMS: 30_000,
            serverSelectionTimeoutMS: 8_000,
          }
        : {
            maxPoolSize: 20,
            serverSelectionTimeoutMS: allowLocalFallback ? 2500 : 8000,
          }
    );
    await client.connect();
    const db = client.db();
    cachedClient = client;
    cachedDb = db;
    activeBackend = "mongodb";
    return { client, db };
  } catch (err) {
    if (hasBlobStorageCredentials()) {
      console.warn(
        "[PulseAI Hub] MongoDB unreachable; falling back to connected Vercel Blob cloud store."
      );
      const db = await createVercelBlobDb();
      cachedClient = null;
      cachedDb = db;
      activeBackend = "vercel-blob";
      return { client: null, db };
    }
    if (!allowLocalFallback) {
      throw err;
    }
    const repoRoot = path.resolve(resolveConfigDir(), "..");
    const localDbPath = process.env.LOCAL_FILE_DB_DIR || path.join(repoRoot, ".data", "local-db");
    console.warn(
      `[PulseAI Hub] MongoDB unreachable at ${mongoUri}; falling back to local dev store at ${localDbPath}. Start Docker MongoDB or set MONGODB_URI (e.g. Atlas) for production.`
    );
    cachedClient = null;
    cachedDb = createLocalFileDb(localDbPath);
    activeBackend = "local-file-dev";
    return { client: null, db: cachedDb };
  }
}

export async function flushCloudDb(force = false): Promise<void> {
  flushLocalFileDbs();
  if (activeBackend === "vercel-blob") {
    await flushVercelBlobDb(force);
  }
}

export async function reloadCloudDbIfStale(force = false): Promise<void> {
  if (activeBackend === "vercel-blob") {
    await reloadVercelBlobDbIfStale(force);
  }
}

export async function closeMongo(): Promise<void> {
  await flushCloudDb();
  if (cachedClient) {
    await cachedClient.close();
  }
  cachedClient = null;
  cachedDb = null;
  activeBackend = "mongodb";
}

export async function ensureIndexes(db: Db): Promise<void> {
  if (activeBackend !== "mongodb") return;

  // items
  const items = db.collection("items");
  await Promise.all([
    items.createIndex({ urlHash: 1 }, { unique: true }),
    items.createIndex({ id: 1 }, { unique: true }),
    items.createIndex({ canonicalUrl: 1 }),
    items.createIndex({ section: 1, publishedAt: -1 }),
    items.createIndex({ category: 1, publishedAt: -1 }),
    items.createIndex({ country: 1, publishedAt: -1 }),
    items.createIndex({ tier: 1, publishedAt: -1 }),
    items.createIndex({ language: 1, publishedAt: -1 }),
    items.createIndex({ relevanceScore: -1, publishedAt: -1 }),
    items.createIndex({ isBreaking: 1, publishedAt: -1 }),
    items.createIndex({ isAiStartup: 1, publishedAt: -1 }),
    items.createIndex({ publishedAt: -1 }),
    items.createIndex(
      {
        title: "text",
        summary: "text",
        tags: "text",
        "entities.name": "text",
      },
      { name: "items_fulltext_idx", default_language: "none" }
    ),
  ]);

  // url_cache
  await db.collection("url_cache").createIndex({ urlHash: 1 }, { unique: true });

  // audit_items
  await Promise.all([
    db.collection("audit_items").createIndex({ urlHash: 1 }),
    db.collection("audit_items").createIndex({ createdAt: -1 }),
  ]);

  // entities
  await Promise.all([
    db.collection("entities").createIndex({ slug: 1 }, { unique: true }),
    db.collection("entities").createIndex({ status: 1, mentionCount: -1 }),
  ]);

  // source_health
  await db.collection("source_health").createIndex({ sourceName: 1 }, { unique: true });

  // changelog_snapshots
  await db.collection("changelog_snapshots").createIndex({ sourceName: 1 }, { unique: true });

  // llm_budget_daily
  await db.collection("llm_budget_daily").createIndex({ dateUtc: 1 }, { unique: true });

  // trends
  await db.collection("trends").createIndex({ weekStartUtc: 1 }, { unique: true });

  // submissions
  await Promise.all([
    db.collection("submissions").createIndex({ canonicalUrl: 1 }),
    db.collection("submissions").createIndex({ status: 1, submittedAt: -1 }),
  ]);
}
