import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type { Db } from "mongodb";

const DATE_FIELDS = new Set([
  "publishedAt",
  "fetchedAt",
  "createdAt",
  "updatedAt",
  "lastRunAt",
  "lastSuccessAt",
  "lastSeenAt",
  "firstSeenAt",
  "breakingAlertSentAt",
  "submittedAt",
  "weekStartUtc",
  "computedAt",
  "lastHeartbeatAt",
  "startedAt",
  "finishedAt",
  "requestedAt",
  "queuedAt",
]);

function reviveDates(value: unknown, key?: string): unknown {
  if (typeof value === "string" && key && DATE_FIELDS.has(key)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (Array.isArray(value)) {
    return value.map((item) => reviveDates(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = reviveDates(v, k);
    }
    return out;
  }
  return value;
}

function cloneDoc<T>(doc: T): T {
  return reviveDates(JSON.parse(JSON.stringify(doc))) as T;
}

function getFieldValues(doc: Record<string, unknown>, fieldPath: string): unknown[] {
  const parts = fieldPath.split(".");
  let current: unknown[] = [doc];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const item of current) {
      if (item === null || item === undefined) continue;
      if (Array.isArray(item)) {
        for (const el of item) {
          if (el && typeof el === "object" && part in (el as Record<string, unknown>)) {
            next.push((el as Record<string, unknown>)[part]);
          }
        }
      } else if (typeof item === "object") {
        const val = (item as Record<string, unknown>)[part];
        if (Array.isArray(val)) {
          next.push(...val);
        } else {
          next.push(val);
        }
      }
    }
    current = next;
  }
  return current.length === 0 ? [undefined] : current;
}

function toComparable(val: unknown): number | string | boolean | null | undefined {
  if (val instanceof Date) return val.getTime();
  return val as number | string | boolean | null | undefined;
}

function matchesCondition(actualValues: unknown[], condition: unknown): boolean {
  if (condition instanceof RegExp) {
    return actualValues.some((v) => typeof v === "string" && condition.test(v));
  }

  if (condition && typeof condition === "object" && !(condition instanceof Date) && !Array.isArray(condition)) {
    const ops = condition as Record<string, unknown>;
    const opKeys = Object.keys(ops);
    if (opKeys.length > 0 && opKeys.every((k) => k.startsWith("$"))) {
      return opKeys.every((op) => {
        const expected = ops[op];
        switch (op) {
          case "$in": {
            const arr = (expected as unknown[]).map(toComparable);
            return actualValues.some((v) => arr.includes(toComparable(v)));
          }
          case "$ne": {
            const exp = toComparable(expected);
            return actualValues.every((v) => toComparable(v) !== exp);
          }
          case "$gt": {
            const exp = toComparable(expected);
            return actualValues.some((v) => {
              const c = toComparable(v);
              return c !== undefined && c !== null && exp !== undefined && exp !== null && c > exp;
            });
          }
          case "$gte": {
            const exp = toComparable(expected);
            return actualValues.some((v) => {
              const c = toComparable(v);
              return c !== undefined && c !== null && exp !== undefined && exp !== null && c >= exp;
            });
          }
          case "$lt": {
            const exp = toComparable(expected);
            return actualValues.some((v) => {
              const c = toComparable(v);
              return c !== undefined && c !== null && exp !== undefined && exp !== null && c < exp;
            });
          }
          case "$lte": {
            const exp = toComparable(expected);
            return actualValues.some((v) => {
              const c = toComparable(v);
              return c !== undefined && c !== null && exp !== undefined && exp !== null && c <= exp;
            });
          }
          default:
            return true;
        }
      });
    }
  }

  const exp = toComparable(condition);
  return actualValues.some((v) => toComparable(v) === exp);
}

function matchesFilter(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  for (const [key, condition] of Object.entries(filter)) {
    if (condition === undefined) continue;
    if (key === "$or" && Array.isArray(condition)) {
      if (!condition.some((sub) => matchesFilter(doc, sub as Record<string, unknown>))) {
        return false;
      }
      continue;
    }
    if (key === "$and" && Array.isArray(condition)) {
      if (!condition.every((sub) => matchesFilter(doc, sub as Record<string, unknown>))) {
        return false;
      }
      continue;
    }
    const actualValues = getFieldValues(doc, key);
    if (!matchesCondition(actualValues, condition)) {
      return false;
    }
  }
  return true;
}

function setNestedField(doc: Record<string, unknown>, fieldPath: string, value: unknown): void {
  const parts = fieldPath.split(".");
  let curr: Record<string, unknown> = doc;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!curr[part] || typeof curr[part] !== "object") {
      curr[part] = {};
    }
    curr = curr[part] as Record<string, unknown>;
  }
  curr[parts[parts.length - 1]] = value;
}

function applyUpdate(
  doc: Record<string, unknown>,
  update: Record<string, unknown>,
  isInsert: boolean
): void {
  if (isInsert && update.$setOnInsert && typeof update.$setOnInsert === "object") {
    for (const [k, v] of Object.entries(update.$setOnInsert as Record<string, unknown>)) {
      setNestedField(doc, k, cloneDoc(v));
    }
  }
  if (update.$set && typeof update.$set === "object") {
    for (const [k, v] of Object.entries(update.$set as Record<string, unknown>)) {
      setNestedField(doc, k, cloneDoc(v));
    }
  }
  if (update.$inc && typeof update.$inc === "object") {
    for (const [k, v] of Object.entries(update.$inc as Record<string, unknown>)) {
      const current = Number(doc[k] ?? 0);
      doc[k] = Number((current + Number(v)).toFixed(6));
    }
  }
  if (update.$addToSet && typeof update.$addToSet === "object") {
    for (const [k, v] of Object.entries(update.$addToSet as Record<string, unknown>)) {
      const arr = Array.isArray(doc[k]) ? (doc[k] as unknown[]) : [];
      if (!arr.includes(v)) arr.push(cloneDoc(v));
      doc[k] = arr;
    }
  }
}

type Row = Record<string, unknown>;

/**
 * One JSON file per collection with debounced (batched) writes so continuous
 * 24/7 ingestion stays fast, while other processes (API) see changes via mtime.
 */
class LocalCollectionFile {
  rows: Row[] = [];
  private lastMtimeMs = 0;
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly filePath: string) {
    this.reloadIfNeeded();
  }

  reloadIfNeeded(): void {
    // Never discard this process's own unsaved writes
    if (this.dirty || !fs.existsSync(this.filePath)) return;
    try {
      const stat = fs.statSync(this.filePath);
      if (stat.mtimeMs !== this.lastMtimeMs) {
        const raw = fs.readFileSync(this.filePath, "utf8");
        this.rows = raw.trim() ? (reviveDates(JSON.parse(raw)) as Row[]) : [];
        this.lastMtimeMs = stat.mtimeMs;
      }
    } catch {
      // Transient read race with another process writing; keep last good copy
    }
  }

  markDirty(): void {
    this.dirty = true;
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), 250);
      this.timer.unref?.();
    }
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;

    const payload = JSON.stringify(this.rows);
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    let ok = false;
    try {
      fs.writeFileSync(tmp, payload, "utf8");
      fs.renameSync(tmp, this.filePath);
      ok = true;
    } catch {
      try {
        fs.writeFileSync(this.filePath, payload, "utf8");
        ok = true;
      } catch {
        ok = false;
      }
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore
      }
    }

    if (!ok) {
      this.timer = setTimeout(() => this.flush(), 500);
      this.timer.unref?.();
      return;
    }

    this.dirty = false;
    try {
      this.lastMtimeMs = fs.statSync(this.filePath).mtimeMs;
    } catch {
      // ignore
    }
  }
}

class LocalFileStore {
  private files = new Map<string, LocalCollectionFile>();

  constructor(private readonly dirPath: string) {
    fs.mkdirSync(this.dirPath, { recursive: true });
  }

  private file(name: string): LocalCollectionFile {
    let f = this.files.get(name);
    if (!f) {
      f = new LocalCollectionFile(path.join(this.dirPath, `${name}.json`));
      this.files.set(name, f);
    }
    return f;
  }

  getCollection(name: string): Row[] {
    const f = this.file(name);
    f.reloadIfNeeded();
    return f.rows;
  }

  save(name: string): void {
    this.file(name).markDirty();
  }

  flushAll(): void {
    for (const f of this.files.values()) f.flush();
  }
}

const openStores: LocalFileStore[] = [];
let exitHookRegistered = false;

export function flushLocalFileDbs(): void {
  for (const s of openStores) s.flushAll();
}

export function createLocalFileDb(dirPath: string): Db {
  const store = new LocalFileStore(dirPath);
  openStores.push(store);
  if (!exitHookRegistered) {
    exitHookRegistered = true;
    process.on("exit", () => flushLocalFileDbs());
  }

  const dbLike = {
    async command(_cmd: Record<string, unknown>) {
      return { ok: 1, mode: "local-file-db" };
    },
    collection(name: string) {
      return {
        async createIndex() {
          return `${name}_idx`;
        },
        async findOne(filter: Record<string, unknown> = {}) {
          const rows = store.getCollection(name);
          const hit = rows.find((doc) => matchesFilter(doc, filter));
          return hit ? cloneDoc(hit) : null;
        },
        find(filter: Record<string, unknown> = {}) {
          let sortSpec: Record<string, 1 | -1> | null = null;
          let skipCount = 0;
          let limitCount: number | null = null;

          const execute = () => {
            const rows = store.getCollection(name).filter((doc) => matchesFilter(doc, filter));
            const sorted = sortSpec
              ? [...rows].sort((a, b) => {
                  for (const [field, dir] of Object.entries(sortSpec!)) {
                    const av = toComparable(getFieldValues(a, field)[0]) ?? 0;
                    const bv = toComparable(getFieldValues(b, field)[0]) ?? 0;
                    if (av < bv) return dir === 1 ? -1 : 1;
                    if (av > bv) return dir === 1 ? 1 : -1;
                  }
                  return 0;
                })
              : rows;
            const sliced =
              limitCount !== null
                ? sorted.slice(skipCount, skipCount + limitCount)
                : sorted.slice(skipCount);
            return sliced.map((d) => cloneDoc(d));
          };

          const cursor = {
            sort(spec: Record<string, 1 | -1>) {
              sortSpec = spec;
              return cursor;
            },
            skip(n: number) {
              skipCount = n;
              return cursor;
            },
            limit(n: number) {
              limitCount = n;
              return cursor;
            },
            async toArray() {
              return execute();
            },
            async next() {
              return execute()[0] ?? null;
            },
          };
          return cursor;
        },
        async countDocuments(filter: Record<string, unknown> = {}) {
          return store.getCollection(name).filter((doc) => matchesFilter(doc, filter)).length;
        },
        async insertOne(doc: Record<string, unknown>) {
          const rows = store.getCollection(name);
          const insertedId = doc._id ?? crypto.randomUUID();
          const record = cloneDoc({ _id: insertedId, ...doc });
          rows.push(record);
          store.save(name);
          return { acknowledged: true, insertedId };
        },
        async updateOne(
          filter: Record<string, unknown>,
          update: Record<string, unknown>,
          options?: { upsert?: boolean }
        ) {
          const rows = store.getCollection(name);
          const idx = rows.findIndex((doc) => matchesFilter(doc, filter));
          if (idx >= 0) {
            applyUpdate(rows[idx], update, false);
            store.save(name);
            return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
          }
          if (options?.upsert) {
            const base: Record<string, unknown> = { _id: crypto.randomUUID() };
            for (const [k, v] of Object.entries(filter)) {
              if (!k.startsWith("$") && (typeof v !== "object" || v instanceof Date || v === null)) {
                base[k] = cloneDoc(v);
              }
            }
            applyUpdate(base, update, true);
            rows.push(base);
            store.save(name);
            return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
          }
          return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
        },
        async findOneAndUpdate(
          filter: Record<string, unknown>,
          update: Record<string, unknown>,
          options?: { upsert?: boolean; returnDocument?: "before" | "after" }
        ) {
          const rows = store.getCollection(name);
          const idx = rows.findIndex((doc) => matchesFilter(doc, filter));
          if (idx >= 0) {
            const before = cloneDoc(rows[idx]);
            applyUpdate(rows[idx], update, false);
            store.save(name);
            return options?.returnDocument === "after" ? cloneDoc(rows[idx]) : before;
          }
          if (options?.upsert) {
            const base: Record<string, unknown> = { _id: crypto.randomUUID() };
            for (const [k, v] of Object.entries(filter)) {
              if (!k.startsWith("$") && (typeof v !== "object" || v instanceof Date || v === null)) {
                base[k] = cloneDoc(v);
              }
            }
            applyUpdate(base, update, true);
            rows.push(base);
            store.save(name);
            return options?.returnDocument === "after" ? cloneDoc(base) : null;
          }
          return null;
        },
        async deleteOne(filter: Record<string, unknown>) {
          const rows = store.getCollection(name);
          const idx = rows.findIndex((doc) => matchesFilter(doc, filter));
          if (idx >= 0) {
            rows.splice(idx, 1);
            store.save(name);
            return { acknowledged: true, deletedCount: 1 };
          }
          return { acknowledged: true, deletedCount: 0 };
        },
      };
    },
  };

  return dbLike as unknown as Db;
}
