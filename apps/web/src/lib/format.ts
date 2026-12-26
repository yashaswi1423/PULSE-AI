export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL !== undefined
    ? process.env.NEXT_PUBLIC_API_URL.trim().replace(/\/+$/, "")
    : process.env.NODE_ENV === "production"
      ? ""
      : "http://localhost:4000";

export const DEFAULT_TIMEZONE =
  process.env.NEXT_PUBLIC_DEFAULT_TIMEZONE || "Asia/Kolkata";

export function getViewerTimezone(): string {
  if (typeof window === "undefined") return DEFAULT_TIMEZONE;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function formatViewerDateTime(isoDate: string | null | undefined, tz?: string): string {
  if (!isoDate) return "Never";
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const timeZone = tz || getViewerTimezone();
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

export function formatRelativeTime(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Math.max(0, Date.now() - d.getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatViewerDateTime(isoDate);
}

export function countryToFlag(countryCode: string): string {
  const code = (countryCode || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "🌐";
  const first = 0x1f1e6 + (code.charCodeAt(0) - 65);
  const second = 0x1f1e6 + (code.charCodeAt(1) - 65);
  return String.fromCodePoint(first, second);
}

export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  kn: "Kannada",
  te: "Telugu",
  ta: "Tamil",
  hi: "Hindi",
  ml: "Malayalam",
  mr: "Marathi",
  bn: "Bengali",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
};

export const CATEGORIES = [
  "ai-model",
  "open-weight-model",
  "ai-tool",
  "ai-website",
  "ai-design",
  "dev-tooling",
  "agent",
  "rag",
  "mcp",
  "product-management",
  "policy",
  "startup",
  "funding",
  "launch",
  "event",
  "other",
] as const;

export const SOURCE_TYPES = [
  "rss",
  "changelog-diff",
  "hackernews",
  "reddit",
  "github",
  "huggingface",
  "arxiv",
  "producthunt",
  "google-news-rss",
  "youtube",
  "manual",
] as const;
