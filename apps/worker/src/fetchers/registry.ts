import type { SourceType } from "@pulseai/shared";
import { RssBasedFetcher } from "./rss.js";
import { ChangelogDiffFetcher } from "./changelog.js";
import { AggregatorApiFetcher } from "./apis.js";
import type { SourceFetcher } from "./types.js";

const fetchers: SourceFetcher[] = [
  new RssBasedFetcher(),
  new ChangelogDiffFetcher(),
  new AggregatorApiFetcher(),
];

const fetcherMap = new Map<SourceType, SourceFetcher>();
for (const fetcher of fetchers) {
  for (const type of fetcher.supportedTypes) {
    fetcherMap.set(type, fetcher);
  }
}

export function getFetcherForType(type: SourceType): SourceFetcher | null {
  return fetcherMap.get(type) ?? null;
}
