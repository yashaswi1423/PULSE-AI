import Parser from "rss-parser";
import type { RawFetchedItem, SourceConfig } from "@pulseai/shared";
import { toUtcDate } from "@pulseai/shared";
import { politeFetch } from "../http/client.js";
import { env } from "../env.js";
import type { FetchContext, FetchResult, SourceFetcher } from "./types.js";

const rssParser = new Parser({
  customFields: {
    item: [
      ["media:thumbnail", "mediaThumbnail"],
      ["media:content", "mediaContent"],
      ["media:group", "mediaGroup"],
      ["yt:videoId", "ytVideoId"],
      ["content:encoded", "contentEncoded"],
    ],
  },
});

function buildGoogleNewsUrl(source: SourceConfig): string {
  const url = new URL(source.url);
  if (source.query) {
    url.searchParams.set("q", source.query);
  }
  const country = source.country === "GLOBAL" ? "US" : source.country.toUpperCase();
  const lang = source.language.toLowerCase();
  url.searchParams.set("hl", `${lang}-${country}`);
  url.searchParams.set("gl", country);
  url.searchParams.set("ceid", `${country}:${lang}`);
  return url.toString();
}

function extractImageUrl(entry: Record<string, unknown>): string | null {
  const enclosure = entry.enclosure as { url?: string; type?: string } | undefined;
  if (enclosure?.url && (!enclosure.type || enclosure.type.startsWith("image/"))) {
    return enclosure.url;
  }
  const mediaThumb = entry.mediaThumbnail as { $?: { url?: string } } | undefined;
  if (mediaThumb?.$?.url) return mediaThumb.$.url;
  const mediaContent = entry.mediaContent as { $?: { url?: string } } | undefined;
  if (mediaContent?.$?.url) return mediaContent.$.url;
  const mediaGroup = entry.mediaGroup as { "media:thumbnail"?: Array<{ $?: { url?: string } }> } | undefined;
  if (mediaGroup?.["media:thumbnail"]?.[0]?.$?.url) {
    return mediaGroup["media:thumbnail"][0].$.url;
  }
  return null;
}

async function fetchYoutubeApiSearch(
  source: SourceConfig,
  context: FetchContext
): Promise<FetchResult> {
  if (!env.YOUTUBE_API_KEY) {
    return {
      items: [],
      etag: context.etag,
      lastModified: context.lastModified,
      httpStatus: null,
      skippedReason: "YOUTUBE_API_KEY not configured (channel RSS feeds remain active).",
    };
  }

  const url = new URL(source.url);
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("order", "date");
  url.searchParams.set("maxResults", "15");
  url.searchParams.set("publishedAfter", context.since.toISOString());
  url.searchParams.set("q", source.query ?? "AI model startup India");
  url.searchParams.set("key", env.YOUTUBE_API_KEY);

  const res = await politeFetch(url.toString(), {
    checkRobots: false,
    etag: context.etag,
  });

  if (res.notModified) {
    return { items: [], etag: res.etag, lastModified: res.lastModified, httpStatus: 304, notModified: true };
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`YouTube API returned HTTP ${res.status}`);
  }

  const data = JSON.parse(res.body) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        description?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  };

  const items: RawFetchedItem[] = [];
  for (const row of data.items ?? []) {
    const videoId = row.id?.videoId;
    const snippet = row.snippet;
    if (!videoId || !snippet?.title) continue;
    items.push({
      title: snippet.title,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      publishedAt: snippet.publishedAt,
      rawText: `Channel: ${snippet.channelTitle ?? "YouTube"}\n${snippet.description ?? ""}`,
      imageUrl: snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? null,
    });
  }

  return {
    items,
    etag: res.etag,
    lastModified: res.lastModified,
    httpStatus: res.status,
  };
}

export class RssBasedFetcher implements SourceFetcher {
  readonly supportedTypes = [
    "rss",
    "google-news-rss",
    "reddit",
    "producthunt",
    "youtube",
  ] as const satisfies readonly ("rss" | "google-news-rss" | "reddit" | "producthunt" | "youtube")[];

  async fetch(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    if (source.type === "youtube" && source.url.includes("googleapis.com/youtube/v3")) {
      return fetchYoutubeApiSearch(source, context);
    }

    const targetUrl =
      source.type === "google-news-rss" ? buildGoogleNewsUrl(source) : source.url;

    const res = await politeFetch(targetUrl, {
      etag: context.etag,
      lastModified: context.lastModified,
      // Standard RSS/Atom & Google News RSS endpoints are designed for syndication
      checkRobots: source.type === "rss",
    });

    if (res.blockedByRobots) {
      return {
        items: [],
        etag: context.etag,
        lastModified: context.lastModified,
        httpStatus: res.status,
        skippedReason: res.blockedReason,
      };
    }

    if (res.notModified) {
      return {
        items: [],
        etag: res.etag,
        lastModified: res.lastModified,
        httpStatus: 304,
        notModified: true,
      };
    }

    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Feed ${source.name} returned HTTP ${res.status}`);
    }

    const feed = await rssParser.parseString(res.body);
    const items: RawFetchedItem[] = [];

    for (const entry of feed.items ?? []) {
      const rawEntry = entry as unknown as Record<string, unknown>;
      const title = entry.title?.trim();
      const link = entry.link?.trim();
      if (!title || !link) continue;

      const published = toUtcDate(entry.isoDate ?? entry.pubDate);
      if (published.getTime() < context.since.getTime()) {
        continue;
      }

      const ytVideoId = typeof rawEntry.ytVideoId === "string" ? rawEntry.ytVideoId : null;
      const rawText = [
        entry.contentSnippet,
        typeof rawEntry.contentEncoded === "string" ? rawEntry.contentEncoded : "",
        entry.content,
        entry.summary,
        ytVideoId ? `YouTube Video ID: ${ytVideoId}` : "",
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 6000);

      items.push({
        title,
        url: link,
        publishedAt: published,
        rawText,
        imageUrl: extractImageUrl(rawEntry),
      });
    }

    return {
      items,
      etag: res.etag,
      lastModified: res.lastModified,
      httpStatus: res.status,
    };
  }
}
