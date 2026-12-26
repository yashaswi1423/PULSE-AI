import fs from "node:fs";
import path from "node:path";
import type { Db } from "mongodb";
import {
  createMemoryCollectionDb,
  reviveDates,
  type CollectionBackingStore,
  type Row,
} from "./memory-db-engine.js";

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

class LocalFileStore implements CollectionBackingStore {
  readonly mode = "local-file-db";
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
  return createMemoryCollectionDb(store);
}
