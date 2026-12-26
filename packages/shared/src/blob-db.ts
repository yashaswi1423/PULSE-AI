import zlib from "node:zlib";
import { get, put } from "@vercel/blob";
import type { Db } from "mongodb";
import {
  createMemoryCollectionDb,
  reviveDates,
  type CollectionBackingStore,
  type Row,
} from "./memory-db-engine.js";

const SNAPSHOT_PATH = process.env.BLOB_DB_PATH || "db/pulseai-snapshot.json.gz";
const READ_TTL_MS = 60_000;
const MAX_ITEMS = 1500;
const MAX_URL_CACHE = 5000;
const MAX_AUDIT_ITEMS = 300;

async function streamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function pruneCollections(data: Record<string, Row[]>): void {
  if (Array.isArray(data.items) && data.items.length > MAX_ITEMS) {
    data.items.sort((a, b) => {
      const ta = a.publishedAt instanceof Date ? a.publishedAt.getTime() : new Date(String(a.publishedAt ?? 0)).getTime();
      const tb = b.publishedAt instanceof Date ? b.publishedAt.getTime() : new Date(String(b.publishedAt ?? 0)).getTime();
      return tb - ta;
    });
    data.items = data.items.slice(0, MAX_ITEMS);
  }
  if (Array.isArray(data.url_cache) && data.url_cache.length > MAX_URL_CACHE) {
    data.url_cache = data.url_cache.slice(-MAX_URL_CACHE);
  }
  if (Array.isArray(data.audit_items) && data.audit_items.length > MAX_AUDIT_ITEMS) {
    data.audit_items = data.audit_items.slice(-MAX_AUDIT_ITEMS);
  }
}

export class VercelBlobStore implements CollectionBackingStore {
  readonly mode = "vercel-blob";
  private collections: Record<string, Row[]> = {};
  private dirty = false;
  private loaded = false;
  private lastLoadedAt = 0;
  private lastEtag: string | undefined;
  private inflightLoad: Promise<void> | null = null;
  private inflightFlush: Promise<void> | null = null;

  getCollection(name: string): Row[] {
    if (!this.collections[name]) {
      this.collections[name] = [];
    }
    return this.collections[name];
  }

  save(_name: string): void {
    this.dirty = true;
  }

  async reloadIfStale(force = false): Promise<void> {
    if (this.dirty) return;
    if (!force && this.loaded && Date.now() - this.lastLoadedAt < READ_TTL_MS) {
      return;
    }
    if (this.inflightLoad) {
      return this.inflightLoad;
    }
    this.inflightLoad = this.loadFromBlob()
      .catch((err) => {
        console.warn("[PulseAI Hub] Failed refreshing snapshot from Vercel Blob:", err instanceof Error ? err.message : err);
      })
      .finally(() => {
        this.inflightLoad = null;
      });
    return this.inflightLoad;
  }

  private async loadFromBlob(): Promise<void> {
    const result = await get(SNAPSHOT_PATH, {
      access: "private",
      useCache: false,
      ...(this.lastEtag ? { ifNoneMatch: this.lastEtag } : {}),
    });

    this.lastLoadedAt = Date.now();
    this.loaded = true;

    if (!result) {
      return;
    }
    if (result.statusCode === 304 || !result.stream) {
      return;
    }

    const buf = await streamToBuffer(result.stream);
    if (buf.length === 0) return;

    const jsonText =
      buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b
        ? zlib.gunzipSync(buf).toString("utf8")
        : buf.toString("utf8");

    const parsed = reviveDates(JSON.parse(jsonText)) as Record<string, Row[]>;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      this.collections = parsed;
      this.lastEtag = result.blob.etag;
    }
  }

  async flush(force = false): Promise<void> {
    if (!this.dirty && !force) return;
    if (this.inflightFlush) {
      await this.inflightFlush;
      if (!this.dirty) return;
    }

    this.inflightFlush = (async () => {
      pruneCollections(this.collections);
      const rawJson = JSON.stringify(this.collections);
      const gz = zlib.gzipSync(Buffer.from(rawJson, "utf8"), { level: 6 });

      const uploaded = await put(SNAPSHOT_PATH, gz, {
        access: "private",
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: "application/gzip",
      });

      this.dirty = false;
      this.loaded = true;
      this.lastLoadedAt = Date.now();
      this.lastEtag = uploaded.etag;
    })().finally(() => {
      this.inflightFlush = null;
    });

    return this.inflightFlush;
  }
}

let activeBlobStore: VercelBlobStore | null = null;

export async function createVercelBlobDb(): Promise<Db> {
  const store = new VercelBlobStore();
  activeBlobStore = store;
  await store.reloadIfStale(true);
  return createMemoryCollectionDb(store);
}

export async function flushVercelBlobDb(force = false): Promise<void> {
  if (activeBlobStore) {
    await activeBlobStore.flush(force);
  }
}

export async function reloadVercelBlobDbIfStale(force = false): Promise<void> {
  if (activeBlobStore) {
    await activeBlobStore.reloadIfStale(force);
  }
}
