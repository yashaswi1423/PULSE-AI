import Parser from "rss-parser";
import type { RawFetchedItem, SourceConfig } from "@pulseai/shared";
import { toUtcDate } from "@pulseai/shared";
import { politeFetch } from "../http/client.js";
import { env } from "../env.js";
import type { FetchContext, FetchResult, SourceFetcher } from "./types.js";

const atomParser = new Parser();

export class AggregatorApiFetcher implements SourceFetcher {
  readonly supportedTypes = [
    "hackernews",
    "github",
    "huggingface",
    "arxiv",
    "paperswithcode",
  ] as const;

  async fetch(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    switch (source.type) {
      case "hackernews":
        return this.fetchHackerNews(source, context);
      case "github":
        return this.fetchGitHub(source, context);
      case "huggingface":
        return this.fetchHuggingFace(source, context);
      case "arxiv":
        return this.fetchArxiv(source, context);
      case "paperswithcode":
        return this.fetchPapersWithCode(source, context);
      default:
        return { items: [], etag: null, lastModified: null, httpStatus: null };
    }
  }

  private async fetchHackerNews(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const sinceEpoch = Math.floor(context.since.getTime() / 1000);
    const url = `${source.url}?tags=(story,show_hn)&numericFilters=created_at_i>${sinceEpoch},points>15&hitsPerPage=40`;

    const res = await politeFetch(url, { checkRobots: false });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HN Algolia API returned HTTP ${res.status}`);
    }

    const payload = JSON.parse(res.body) as {
      hits?: Array<{
        objectID: string;
        title?: string;
        url?: string;
        story_text?: string;
        created_at?: string;
        points?: number;
        num_comments?: number;
        _tags?: string[];
      }>;
    };

    const items: RawFetchedItem[] = [];
    for (const hit of payload.hits ?? []) {
      if (!hit.title) continue;
      const hnDiscussionUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
      const isShowHn = hit._tags?.includes("show_hn") || hit.title.startsWith("Show HN:");
      items.push({
        title: hit.title,
        url: hit.url || hnDiscussionUrl,
        publishedAt: hit.created_at,
        rawText: [
          isShowHn ? "Show HN launch." : "Hacker News story.",
          `Points: ${hit.points ?? 0}, Comments: ${hit.num_comments ?? 0}`,
          `HN Thread: ${hnDiscussionUrl}`,
          hit.story_text ?? "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    }

    return { items, etag: res.etag, lastModified: res.lastModified, httpStatus: res.status };
  }

  private async fetchGitHub(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const topics = source.topics?.length ? source.topics : ["llm", "agents", "mcp", "rag"];
    const sinceDate = context.since.toISOString().slice(0, 10);
    const topicClause = topics.map((t) => `topic:${t}`).join(" ");
    const q = encodeURIComponent(`(${topicClause}) pushed:>=${sinceDate} stars:>=25`);
    const url = `${source.url}?q=${q}&sort=updated&order=desc&per_page=25`;

    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
    };
    if (env.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
    }

    const res = await politeFetch(url, { checkRobots: false, headers, etag: context.etag });
    if (res.notModified) {
      return { items: [], etag: res.etag, lastModified: res.lastModified, httpStatus: 304, notModified: true };
    }
    if (res.status === 403 || res.status === 429) {
      return {
        items: [],
        etag: context.etag,
        lastModified: context.lastModified,
        httpStatus: res.status,
        skippedReason: "GitHub API rate limit reached; set GITHUB_TOKEN in .env for higher limits.",
      };
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`GitHub API returned HTTP ${res.status}`);
    }

    const payload = JSON.parse(res.body) as {
      items?: Array<{
        full_name: string;
        html_url: string;
        homepage?: string | null;
        description?: string | null;
        stargazers_count?: number;
        topics?: string[];
        pushed_at?: string;
        created_at?: string;
      }>;
    };

    const items: RawFetchedItem[] = (payload.items ?? []).map((repo) => ({
      title: `GitHub: ${repo.full_name} (${repo.stargazers_count ?? 0}★)`,
      url: repo.html_url,
      publishedAt: repo.pushed_at ?? repo.created_at,
      rawText: [
        repo.description ?? "",
        repo.homepage ? `Official site: ${repo.homepage}` : "",
        repo.topics?.length ? `Topics: ${repo.topics.join(", ")}` : "",
        `Repo: ${repo.html_url}`,
      ]
        .filter(Boolean)
        .join("\n"),
    }));

    return { items, etag: res.etag, lastModified: res.lastModified, httpStatus: res.status };
  }

  private async fetchHuggingFace(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const url = `${source.url}?sort=trendingScore&direction=-1&limit=25`;
    const res = await politeFetch(url, { checkRobots: false, etag: context.etag });
    if (res.notModified) {
      return { items: [], etag: res.etag, lastModified: res.lastModified, httpStatus: 304, notModified: true };
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Hugging Face API returned HTTP ${res.status}`);
    }

    const rows = JSON.parse(res.body) as Array<{
      id?: string;
      modelId?: string;
      pipeline_tag?: string;
      likes?: number;
      downloads?: number;
      tags?: string[];
      lastModified?: string;
      createdAt?: string;
    }>;

    const items: RawFetchedItem[] = [];
    for (const row of rows) {
      const modelId = row.id ?? row.modelId;
      if (!modelId) continue;
      const published = toUtcDate(row.lastModified ?? row.createdAt);
      if (published.getTime() < context.since.getTime()) continue;
      const modelUrl = `https://huggingface.co/${modelId}`;
      items.push({
        title: `Hugging Face Model: ${modelId}`,
        url: modelUrl,
        publishedAt: published,
        rawText: [
          `Open-weight model on Hugging Face: ${modelId}`,
          row.pipeline_tag ? `Task: ${row.pipeline_tag}` : "",
          `Likes: ${row.likes ?? 0}, Downloads: ${row.downloads ?? 0}`,
          row.tags?.length ? `Tags: ${row.tags.slice(0, 10).join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    }

    return { items, etag: res.etag, lastModified: res.lastModified, httpStatus: res.status };
  }

  private async fetchArxiv(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const query = encodeURIComponent(source.query ?? "cat:cs.AI OR cat:cs.CL OR cat:cs.LG");
    const url = `${source.url}?search_query=${query}&sortBy=submittedDate&sortOrder=descending&max_results=20`;
    const res = await politeFetch(url, { checkRobots: false });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`arXiv API returned HTTP ${res.status}`);
    }

    const feed = await atomParser.parseString(res.body);
    const items: RawFetchedItem[] = [];
    for (const entry of feed.items ?? []) {
      if (!entry.title || !entry.link) continue;
      const published = toUtcDate(entry.isoDate ?? entry.pubDate);
      if (published.getTime() < context.since.getTime()) continue;
      items.push({
        title: entry.title.replace(/\s+/g, " ").trim(),
        url: entry.link,
        publishedAt: published,
        rawText: (entry.summary ?? entry.contentSnippet ?? "").replace(/\s+/g, " ").trim(),
      });
    }

    return { items, etag: res.etag, lastModified: res.lastModified, httpStatus: res.status };
  }

  private async fetchPapersWithCode(source: SourceConfig, context: FetchContext): Promise<FetchResult> {
    const res = await politeFetch(`${source.url}?ordering=-published&items_per_page=15`, {
      checkRobots: true,
      etag: context.etag,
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

    // Papers with Code API may redirect or return HTML if deprecated; skip cleanly per Section 10 rules
    if (res.status < 200 || res.status >= 300 || !res.body.trim().startsWith("{")) {
      return {
        items: [],
        etag: context.etag,
        lastModified: context.lastModified,
        httpStatus: res.status,
        skippedReason: "Papers with Code JSON API is currently unavailable or redirected; skipped gracefully.",
      };
    }

    const payload = JSON.parse(res.body) as {
      results?: Array<{
        title?: string;
        url_abs?: string;
        url_pdf?: string;
        abstract?: string;
        published?: string;
      }>;
    };

    const items: RawFetchedItem[] = [];
    for (const row of payload.results ?? []) {
      const url = row.url_abs ?? row.url_pdf;
      if (!row.title || !url) continue;
      const published = toUtcDate(row.published);
      if (published.getTime() < context.since.getTime()) continue;
      items.push({
        title: row.title,
        url,
        publishedAt: published,
        rawText: row.abstract ?? "",
      });
    }

    return { items, etag: res.etag, lastModified: res.lastModified, httpStatus: res.status };
  }
}
