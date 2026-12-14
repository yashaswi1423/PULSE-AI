"use client";

import {
  BookOpen,
  ExternalLink,
  Flame,
  Github,
  Globe,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { StoryItem } from "@/lib/types";
import {
  formatViewerDateTime,
  LANGUAGE_LABELS,
} from "@/lib/format";
import { CountryFlag } from "./CountryFlag";

interface StoryDetailModalProps {
  item: StoryItem | null;
  onClose: () => void;
}

export function StoryDetailModal({ item, onClose }: StoryDetailModalProps) {
  if (!item) return null;

  const langLabel = LANGUAGE_LABELS[item.language] ?? item.language.toUpperCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-surface-900 p-6 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {item.isBreaking && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-300 ring-1 ring-rose-500/40">
                <Flame className="h-3.5 w-3.5" /> Breaking
              </span>
            )}
            <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-semibold uppercase text-cyan-300 ring-1 ring-cyan-500/30">
              {item.section}
            </span>
            <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200">
              {item.category}
            </span>
            {item.isAiStartup && (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-semibold text-violet-300 ring-1 ring-violet-500/30">
                <Sparkles className="h-3 w-3" /> AI Startup
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <h2 className="mb-3 text-xl font-bold leading-snug text-white">{item.title}</h2>
        <p className="mb-4 rounded-xl border border-slate-800 bg-surface-950/70 p-4 text-sm leading-relaxed text-slate-200">
          {item.summary}
        </p>

        {(item.pricingSummary || item.eventInfo) && (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-3 text-xs">
            {item.pricingSummary && (
              <span className="font-mono font-semibold text-emerald-300">
                💰 {item.pricingSummary}
              </span>
            )}
            {item.eventInfo?.city && (
              <span className="text-amber-200">📍 {item.eventInfo.city}{item.eventInfo.venue ? ` — ${item.eventInfo.venue}` : ""}</span>
            )}
            {item.eventInfo?.eventDate && (
              <span className="text-cyan-200">🗓 {item.eventInfo.eventDate}</span>
            )}
          </div>
        )}

        {/* Intelligence Scores */}
        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-surface-950/60 p-3">
            <div className="text-[11px] text-slate-400">Builder Score</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-cyan-300">
              {item.relevanceScore}/10
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-surface-950/60 p-3">
            <div className="text-[11px] text-slate-400">India Relevance</div>
            <div className="mt-0.5 font-mono text-lg font-bold text-amber-300">
              {item.indiaRelevance}/3
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-surface-950/60 p-3">
            <div className="text-[11px] text-slate-400">Region &amp; Lang</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-white">
              <CountryFlag code={item.country} className="h-3.5 w-5" />
              <span>{item.country} • {langLabel}</span>
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-surface-950/60 p-3">
            <div className="text-[11px] text-slate-400">Confidence</div>
            <div className="mt-0.5 flex items-center gap-1 font-mono text-lg font-bold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              {Math.round((item.confidence ?? 0.8) * 100)}%
            </div>
          </div>
        </div>

        {/* Region Hubs */}
        {item.regionTags?.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <MapPin className="h-3.5 w-3.5 text-amber-400" /> Hubs:
            </span>
            {item.regionTags.map((r) => (
              <span
                key={r}
                className="rounded-md bg-amber-500/10 px-2 py-0.5 text-xs font-medium capitalize text-amber-200 ring-1 ring-amber-500/25"
              >
                {r}
              </span>
            ))}
          </div>
        )}

        {/* Merged Sources List */}
        <div className="mb-5">
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            Merged Sources ({item.sources?.length ?? 1})
          </h3>
          <div className="space-y-2">
            {(item.sources ?? []).map((src, idx) => (
              <a
                key={`${src.canonicalUrl}-${idx}`}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-surface-950/70 px-3 py-2.5 text-xs transition hover:border-cyan-500/40 hover:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{src.name}</span>
                    {idx === 0 && (
                      <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300">
                        Primary
                      </span>
                    )}
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {src.type}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500">{src.url}</div>
                </div>
                <div className="shrink-0 text-right text-[11px] text-slate-400">
                  <div>{formatViewerDateTime(src.publishedAt)}</div>
                  <ExternalLink className="ml-auto mt-0.5 h-3.5 w-3.5 text-cyan-400" />
                </div>
              </a>
            ))}
          </div>
        </div>

        {/* Extracted Entities */}
        {item.entities?.length > 0 && (
          <div className="mb-5">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
              Detected Entities
            </h3>
            <div className="flex flex-wrap gap-2">
              {item.entities.map((ent) => (
                <div
                  key={ent.name}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-800 bg-surface-950 px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-white">{ent.name}</span>
                  <span className="text-[10px] text-slate-400">{ent.type}</span>
                  {ent.officialUrl && (
                    <a
                      href={ent.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-cyan-400 hover:text-cyan-300"
                      title="Official Website"
                    >
                      <Globe className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {ent.githubUrl && (
                    <a
                      href={ent.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-300 hover:text-white"
                      title="GitHub"
                    >
                      <Github className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer Links */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4 text-xs font-semibold">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-slate-950 transition hover:bg-cyan-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Read Primary Source
          </a>
          {item.officialLinks?.officialUrl && (
            <a
              href={item.officialLinks.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-indigo-200 hover:bg-indigo-500/25"
            >
              <Globe className="h-3.5 w-3.5" />
              Official Site
            </a>
          )}
          {item.officialLinks?.githubUrl && (
            <a
              href={item.officialLinks.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-slate-100 hover:bg-slate-700"
            >
              <Github className="h-3.5 w-3.5" />
              GitHub Repo
            </a>
          )}
          {item.officialLinks?.docsUrl && (
            <a
              href={item.officialLinks.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-slate-100 hover:bg-slate-700"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Docs
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
