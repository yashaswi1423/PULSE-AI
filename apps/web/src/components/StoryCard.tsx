"use client";

import {
  Bookmark,
  BookOpen,
  ExternalLink,
  Flame,
  Github,
  Globe,
  Info,
  Layers,
  Sparkles,
} from "lucide-react";
import type { StoryItem } from "@/lib/types";
import {
  formatRelativeTime,
  formatViewerDateTime,
  LANGUAGE_LABELS,
} from "@/lib/format";
import { CountryFlag } from "./CountryFlag";

interface StoryCardProps {
  item: StoryItem;
  isSaved: boolean;
  onToggleSave: (item: StoryItem) => void;
  onSelectTag?: (tag: string) => void;
  onOpenDetail?: (item: StoryItem) => void;
  matchedKeywords?: string[];
}

function scoreTone(score: number): string {
  if (score >= 9) return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40";
  if (score >= 7) return "bg-cyan-500/15 text-cyan-300 ring-cyan-500/40";
  if (score >= 5) return "bg-indigo-500/15 text-indigo-300 ring-indigo-500/40";
  return "bg-slate-700/50 text-slate-300 ring-slate-600/50";
}

function accentTopBar(item: StoryItem): string {
  if (item.isBreaking) return "from-rose-500 via-amber-400 to-rose-500";
  if (item.section === "startups") return "from-emerald-500/80 via-teal-400/70 to-transparent";
  return "from-cyan-500/80 via-indigo-500/70 to-transparent";
}

export function StoryCard({
  item,
  isSaved,
  onToggleSave,
  onSelectTag,
  onOpenDetail,
  matchedKeywords = [],
}: StoryCardProps) {
  const langLabel = LANGUAGE_LABELS[item.language] ?? item.language.toUpperCase();
  const extraSources = Math.max(0, (item.sources?.length ?? 1) - 1);
  const cityHub = item.regionTags?.find((t) =>
    ["bengaluru", "hyderabad", "karnataka", "telangana", "tamil-nadu", "maharashtra"].includes(t)
  );
  const allWatchMatches = Array.from(
    new Set([...(item.matchedWatchlist ?? []), ...matchedKeywords])
  );

  return (
    <article className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-surface-900/85 p-4 backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/40 hover:bg-surface-800/75 hover:shadow-xl hover:shadow-cyan-950/30">
      {/* Subtle top accent bar */}
      <div className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r ${accentTopBar(item)} opacity-80`} />

      <div>
        {/* Top Meta Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {allWatchMatches.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/50">
                🎯 Watch: {allWatchMatches[0]}
              </span>
            )}
            {item.isBreaking && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-500/40">
                <Flame className="h-3 w-3 animate-pulse" />
                Breaking
              </span>
            )}
            <span className="rounded-full bg-slate-800/90 px-2.5 py-0.5 text-[11px] font-medium text-slate-200 ring-1 ring-slate-700/70">
              {item.category}
            </span>
            {item.isAiStartup && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-300 ring-1 ring-violet-500/40">
                <Sparkles className="h-3 w-3" />
                AI Startup
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                item.tier === 1
                  ? "bg-amber-500/10 text-amber-200 ring-1 ring-amber-500/30"
                  : "bg-slate-800/80 text-slate-300"
              }`}
              title={`Country: ${item.country} (Tier ${item.tier})`}
            >
              <CountryFlag code={item.country} className="h-3 w-4" />
              <span>
                {cityHub ? cityHub.replace("-", " ") : item.country}
                {item.tier === 1 ? " • T1" : item.tier === 2 ? " • Asia" : ""}
              </span>
            </span>
            {item.language !== "en" && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/35">
                {langLabel} → EN
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold ring-1 ${scoreTone(item.relevanceScore)}`}
              title="Builder relevance score (1-10)"
            >
              {item.relevanceScore}/10
            </span>
            <button
              type="button"
              onClick={() => onToggleSave(item)}
              aria-label={isSaved ? "Remove from saved" : "Save item"}
              className={`rounded-lg p-1.5 transition ${
                isSaved
                  ? "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <Bookmark className={`h-4 w-4 ${isSaved ? "fill-amber-300" : ""}`} />
            </button>
          </div>
        </div>

        {/* Title (original title preserved even for non-English items) */}
        <h3 className="mb-2 text-[15px] font-bold leading-snug text-white transition group-hover:text-cyan-200">
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {item.title}
          </a>
        </h3>

        {/* 2-line English Summary */}
        <p className="mb-3 line-clamp-3 text-[13px] leading-relaxed text-slate-300/95">
          {item.summary}
        </p>

        {/* Pricing / Event Info Pill (when present) */}
        {(item.pricingSummary || item.eventInfo?.ticketPricing) && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
              💰 {item.pricingSummary || item.eventInfo?.ticketPricing}
            </span>
            {item.eventInfo?.city && (
              <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                📍 {item.eventInfo.city}
              </span>
            )}
          </div>
        )}

        {/* Source Badges */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-md border border-slate-700/80 bg-surface-950/90 px-2 py-0.5 text-[11px] font-semibold text-slate-200">
            {item.sourceName}
          </span>
          {extraSources > 0 && (
            <button
              type="button"
              onClick={() => onOpenDetail?.(item)}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300 transition hover:bg-cyan-500/20"
              title={item.sources.map((s) => s.name).join(", ")}
            >
              <Layers className="h-3 w-3" />+{extraSources} merged
            </button>
          )}
          <span
            className="ml-auto font-mono text-[11px] text-slate-400"
            title={formatViewerDateTime(item.publishedAt)}
          >
            {formatRelativeTime(item.publishedAt)}
          </span>
        </div>

        {/* Tags */}
        {item.tags?.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-1.5">
            {item.tags.slice(0, 5).map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onSelectTag?.(tag)}
                className="rounded-md bg-slate-800/75 px-2 py-0.5 text-[11px] text-slate-300 transition hover:bg-cyan-500/20 hover:text-cyan-200"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Action Links */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/80 pt-3 text-xs font-medium">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800/90 px-3 py-1.5 text-slate-100 transition hover:bg-cyan-500 hover:text-slate-950"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Read source
        </a>

        {item.officialLinks?.officialUrl && (
          <a
            href={item.officialLinks.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-indigo-200 transition hover:bg-indigo-500/25"
          >
            <Globe className="h-3.5 w-3.5" />
            Official site
          </a>
        )}

        {item.officialLinks?.githubUrl && (
          <a
            href={item.officialLinks.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-surface-950 px-2.5 py-1.5 text-slate-200 transition hover:border-slate-500 hover:text-white"
          >
            <Github className="h-3.5 w-3.5" />
            GitHub
          </a>
        )}

        {item.officialLinks?.docsUrl && (
          <a
            href={item.officialLinks.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-surface-950 px-2.5 py-1.5 text-slate-200 transition hover:border-slate-500 hover:text-white"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Docs
          </a>
        )}

        {onOpenDetail && (
          <button
            type="button"
            onClick={() => onOpenDetail(item)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-slate-400 transition hover:bg-slate-800 hover:text-cyan-300"
            title="Inspect merged sources, entities & relevance breakdown"
          >
            <Info className="h-3.5 w-3.5" />
            Details
          </button>
        )}
      </div>
    </article>
  );
}
