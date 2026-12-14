import crypto from "node:crypto";

const TRACKING_PARAMS = new Set([
  "ref",
  "ref_src",
  "ref_url",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
  "spm",
  "source",
  "mkt_tok",
  "vero_id",
  "s",
  "t",
]);

export function canonicalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.protocol = parsed.protocol.toLowerCase();
  parsed.hostname = parsed.hostname.toLowerCase();

  // Strip default ports
  if (
    (parsed.protocol === "http:" && parsed.port === "80") ||
    (parsed.protocol === "https:" && parsed.port === "443")
  ) {
    parsed.port = "";
  }

  // Strip fragment
  parsed.hash = "";

  // Strip tracking query parameters and sort remaining deterministically
  const kept: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
      return;
    }
    kept.push([key, value]);
  });
  kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  parsed.search = "";
  for (const [k, v] of kept) {
    parsed.searchParams.append(k, v);
  }

  // Normalize trailing slash on non-root paths
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

export function hashUrl(canonicalUrl: string): string {
  return crypto.createHash("sha256").update(canonicalUrl).digest("hex");
}

const URL_REGEX = /https?:\/\/[^\s<>"')\]}]+/gi;

export function extractCandidateOfficialUrls(
  rawText: string,
  primaryUrl: string
): { officialUrl: string | null; githubUrl: string | null; docsUrl: string | null } {
  const matches = new Set<string>();
  const primaryHost = safeHost(primaryUrl);

  const candidates = [primaryUrl, ...(rawText.match(URL_REGEX) ?? [])];
  for (const raw of candidates) {
    const cleaned = raw.replace(/[.,;:!?]+$/, "");
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        const normalized =
          parsed.pathname === "/" && !parsed.search && !parsed.hash
            ? parsed.origin
            : parsed.toString();
        matches.add(normalized);
      }
    } catch {
      // Ignore malformed URLs in raw text
    }
  }

  let githubUrl: string | null = null;
  let docsUrl: string | null = null;
  let officialUrl: string | null = null;

  for (const url of matches) {
    const host = safeHost(url);
    if (!host) continue;

    if (!githubUrl && (host === "github.com" || host === "www.github.com")) {
      const segments = new URL(url).pathname.split("/").filter(Boolean);
      if (segments.length >= 2) {
        githubUrl = `https://github.com/${segments[0]}/${segments[1]}`;
      }
      continue;
    }

    if (
      !docsUrl &&
      (host.startsWith("docs.") ||
        host.startsWith("developer.") ||
        host.startsWith("platform.") ||
        url.toLowerCase().includes("/docs"))
    ) {
      docsUrl = url;
      continue;
    }

    if (
      !officialUrl &&
      host !== primaryHost &&
      !isAggregatorHost(host)
    ) {
      officialUrl = url;
    }
  }

  return { officialUrl, githubUrl, docsUrl };
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const AGGREGATOR_HOSTS = new Set([
  "news.ycombinator.com",
  "reddit.com",
  "www.reddit.com",
  "news.google.com",
  "t.co",
  "x.com",
  "twitter.com",
  "linkedin.com",
  "www.linkedin.com",
  "instagram.com",
  "www.instagram.com",
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
]);

function isAggregatorHost(host: string): boolean {
  return AGGREGATOR_HOSTS.has(host);
}
