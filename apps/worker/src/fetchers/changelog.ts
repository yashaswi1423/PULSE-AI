import * as cheerio from "cheerio";
import crypto from "node:crypto";
import type { RawFetchedItem, SourceConfig } from "@pulseai/shared";
import { nowUtc } from "@pulseai/shared";
import { politeFetch } from "../http/client.js";
import type { FetchContext, FetchResult, SourceFetcher } from "./types.js";

interface ChangelogEntry {
  key: string;
  title: string;
  url: string;
  excerpt: string;
}

function extractChangelogEntries(html: string, baseUrl: string): ChangelogEntry[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const entries: ChangelogEntry[] = [];

  // Look for release-note headings, article links, or changelog list items
  const selectors = [
    "article h1, article h2, article h3",
    "main h2, main h3",
    "a[href*='blog'], a[href*='release'], a[href*='changelog'], a[href*='news']",
  ];

  for (const selector of selectors) {
    $(selector).each((_, el) => {
      const node = $(el);
      const text = node.text().replace(/\s+/g, " ").trim();
      if (text.length < 12 || text.length > 220) return;

      let href = node.attr("href") ?? node.find("a").first().attr("href") ?? node.closest("a").attr("href");
      const anchorId = node.attr("id");
      let entryUrl = baseUrl;

      if (href) {
        try {
          entryUrl = new URL(href, baseUrl).toString();
        } catch {
          entryUrl = baseUrl;
        }
      } else if (anchorId) {
        entryUrl = `${baseUrl.split("#")[0]}#${anchorId}`;
      }

      const siblingText = node.next("p, ul, div").text().replace(/\s+/g, " ").trim().slice(0, 600);
      const key = crypto.createHash("sha256").update(`${text.toLowerCase()}|${entryUrl}`).digest("hex").slice(0, 20);
      if (seen.has(key)) return;
      seen.add(key);

      entries.push({
        key,
        title: text,
        url: entryUrl,
        excerpt: siblingText || text,
      });
    });

    if (entries.length >= 25) break;
  }

  return entries.slice(0, 30);
}

export class ChangelogDiffFetcher implements SourceFetcher {
  readonly supportedTypes = ["changelog-diff"] as const;

  async fetch(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const res = await politeFetch(source.url, {
      etag: context.etag,
      lastModified: context.lastModified,
      checkRobots: true,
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
      throw new Error(`Changelog page ${source.name} returned HTTP ${res.status}`);
    }

    const extracted = extractChangelogEntries(res.body, source.url);
    const contentHash = crypto.createHash("sha256").update(extracted.map((e) => e.key).join(",")).digest("hex");

    const snapshots = context.db.collection<{
      sourceName: string;
      url: string;
      contentHash: string;
      entryKeys: string[];
      updatedAt: Date;
    }>("changelog_snapshots");

    const existing = await snapshots.findOne({ sourceName: source.name });
    const now = nowUtc();

    // Update snapshot
    await snapshots.updateOne(
      { sourceName: source.name },
      {
        $set: {
          sourceName: source.name,
          url: source.url,
          contentHash,
          entryKeys: extracted.map((e) => e.key),
          updatedAt: now,
        },
      },
      { upsert: true }
    );

    const previousKeys = new Set(existing?.entryKeys ?? []);
    // On initial snapshot, emit only the top 5 latest entries so first run stays clean;
    // on subsequent runs, emit every genuinely new diff entry.
    const diffEntries = existing
      ? extracted.filter((e) => !previousKeys.has(e.key))
      : extracted.slice(0, 5);

    const items: RawFetchedItem[] = diffEntries.map((entry) => ({
      title: `${source.name}: ${entry.title}`,
      url: entry.url,
      publishedAt: now,
      rawText: entry.excerpt,
      imageUrl: null,
    }));

    return {
      items,
      etag: res.etag,
      lastModified: res.lastModified,
      httpStatus: res.status,
    };
  }
}
