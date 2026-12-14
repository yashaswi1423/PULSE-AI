import type { Db } from "mongodb";
import type { RawFetchedItem, SourceConfig, SourceType } from "@pulseai/shared";

export interface FetchContext {
  db: Db;
  since: Date;
  etag: string | null;
  lastModified: string | null;
}

export interface FetchResult {
  items: RawFetchedItem[];
  etag: string | null;
  lastModified: string | null;
  httpStatus: number | null;
  notModified?: boolean;
  skippedReason?: string;
}

export interface SourceFetcher {
  readonly supportedTypes: readonly SourceType[];
  fetch(source: SourceConfig, context: FetchContext): Promise<FetchResult>;
}
