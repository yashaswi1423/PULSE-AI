import robotsParser from "robots-parser";
import { env } from "../env.js";
import { logger } from "../logger.js";

const FORBIDDEN_SCRAPE_HOSTS = new Set([
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "instagram.com",
  "www.instagram.com",
  "linkedin.com",
  "www.linkedin.com",
]);

export interface PoliteFetchOptions {
  etag?: string | null;
  lastModified?: string | null;
  headers?: Record<string, string>;
  checkRobots?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface PoliteFetchResponse {
  status: number;
  notModified: boolean;
  blockedByRobots: boolean;
  blockedReason?: string;
  etag: string | null;
  lastModified: string | null;
  body: string;
}

interface RobotsCacheEntry {
  fetchedAt: number;
  parser: ReturnType<typeof robotsParser> | null;
}

const robotsCache = new Map<string, RobotsCacheEntry>();
const ROBOTS_TTL_MS = 6 * 3_600_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function isAllowedByRobots(targetUrl: string, userAgent: string): Promise<boolean> {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return false;
  }

  const origin = parsed.origin;
  const cached = robotsCache.get(origin);
  const now = Date.now();

  if (cached && now - cached.fetchedAt < ROBOTS_TTL_MS) {
    if (!cached.parser) return true;
    return cached.parser.isAllowed(targetUrl, userAgent) !== false;
  }

  const robotsUrl = `${origin}/robots.txt`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(robotsUrl, {
      headers: { "User-Agent": userAgent },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      robotsCache.set(origin, { fetchedAt: now, parser: null });
      return true;
    }

    const txt = await res.text();
    const parser = robotsParser(robotsUrl, txt);
    robotsCache.set(origin, { fetchedAt: now, parser });
    return parser.isAllowed(targetUrl, userAgent) !== false;
  } catch {
    robotsCache.set(origin, { fetchedAt: now, parser: null });
    return true;
  }
}

export async function politeFetch(
  url: string,
  options: PoliteFetchOptions = {}
): Promise<PoliteFetchResponse> {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();

  // Strictly forbid scraping social platforms (X, Instagram, LinkedIn)
  if (FORBIDDEN_SCRAPE_HOSTS.has(host)) {
    return {
      status: 403,
      notModified: false,
      blockedByRobots: true,
      blockedReason: `Automated scraping of ${host} is prohibited by PulseAI Hub policy; use manual link submission or legal oEmbed.`,
      etag: null,
      lastModified: null,
      body: "",
    };
  }

  const userAgent = env.HTTP_USER_AGENT;
  if (options.checkRobots !== false) {
    const allowed = await isAllowedByRobots(url, userAgent);
    if (!allowed) {
      return {
        status: 403,
        notModified: false,
        blockedByRobots: true,
        blockedReason: `Disallowed by ${parsed.origin}/robots.txt`,
        etag: null,
        lastModified: null,
        body: "",
      };
    }
  }

  const headers: Record<string, string> = {
    "User-Agent": userAgent,
    Accept: "application/rss+xml, application/atom+xml, application/xml, application/json, text/html;q=0.9, */*;q=0.8",
    ...(options.headers ?? {}),
  };

  if (options.etag) headers["If-None-Match"] = options.etag;
  if (options.lastModified) headers["If-Modified-Since"] = options.lastModified;

  const maxRetries = options.maxRetries ?? 2;
  const timeoutMs = options.timeoutMs ?? 15_000;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, {
        headers,
        redirect: "follow",
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 304) {
        return {
          status: 304,
          notModified: true,
          blockedByRobots: false,
          etag: res.headers.get("etag") ?? options.etag ?? null,
          lastModified: res.headers.get("last-modified") ?? options.lastModified ?? null,
          body: "",
        };
      }

      if (res.status === 429 || res.status >= 500) {
        if (attempt < maxRetries) {
          const backoffMs = Math.min(8000, 1000 * 2 ** attempt + Math.random() * 400);
          logger.warn({ url, status: res.status, attempt, backoffMs }, "Transient HTTP error; backing off");
          await sleep(backoffMs);
          continue;
        }
      }

      const body = await res.text();
      return {
        status: res.status,
        notModified: false,
        blockedByRobots: false,
        etag: res.headers.get("etag"),
        lastModified: res.headers.get("last-modified"),
        body,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        const backoffMs = Math.min(8000, 1000 * 2 ** attempt + Math.random() * 400);
        await sleep(backoffMs);
        continue;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error(`HTTP request failed for ${url}`);
}
