"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, GitMerge, Github, RefreshCw, Sparkles, X } from "lucide-react";
import { CountryFlag } from "@/components/CountryFlag";
import { Navbar } from "@/components/Navbar";
import type { EntitiesResponse, EntityItem } from "@/lib/types";
import { API_BASE_URL } from "@/lib/format";

export default function EntitiesPage() {
  const [tab, setTab] = useState<"discovered" | "tracked" | "dismissed">("discovered");
  const [data, setData] = useState<EntitiesResponse | null>(null);
  const [trackedOptions, setTrackedOptions] = useState<EntityItem[]>([]);
  const [mergeTargetBySlug, setMergeTargetBySlug] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ status: tab });
      if (search.trim()) params.set("search", search.trim());
      const [res, trackedRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/entities?${params.toString()}`),
        fetch(`${API_BASE_URL}/api/entities?status=tracked`),
      ]);
      if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
      const json: EntitiesResponse = await res.json();
      setData(json);
      if (trackedRes.ok) {
        const tJson: EntitiesResponse = await trackedRes.json();
        setTrackedOptions(tJson.entities);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load entities");
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => {
    load();
  }, [load]);

  async function reviewEntity(entity: EntityItem, action: "approve" | "dismiss" | "merge") {
    const targetSlug = mergeTargetBySlug[entity.slug];
    if (action === "merge" && !targetSlug) return;
    setBusySlug(entity.slug);
    try {
      await fetch(`${API_BASE_URL}/api/entities/${entity.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targetSlug: action === "merge" ? targetSlug : undefined,
        }),
      });
      await load();
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">Entities &amp; Dynamic Discovery</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Base entities load from <code className="text-cyan-300">config/entities.json</code>. Newly extracted models, tools, and startups queue under{" "}
              <strong className="text-amber-300">Discovered</strong> so you can Approve, Merge, or Dismiss them.
            </p>
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter entities..."
            className="rounded-xl border border-slate-700 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          {(
            [
              { id: "discovered", label: `Discovered (${data?.counts.discovered ?? 0})` },
              { id: "tracked", label: `Tracked (${data?.counts.tracked ?? 0})` },
              { id: "dismissed", label: `Dismissed (${data?.counts.dismissed ?? 0})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/40"
                  : "bg-surface-900 text-slate-400 hover:text-white"
              }`}
            >
              {t.id === "discovered" && <Sparkles className="h-3.5 w-3.5 text-amber-300" />}
              {t.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <span>Unable to load entities: {error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-100 hover:bg-rose-500/35"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-surface-900" />
            ))}
          </div>
        ) : !data || data.entities.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-surface-900/80 p-10 text-center text-sm text-slate-400">
            No {tab} entities found.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.entities.map((entity) => (
              <div
                key={entity.slug}
                className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-surface-900/85 p-4 backdrop-blur-sm transition hover:border-cyan-500/35"
              >
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                      {entity.type}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400">
                      <CountryFlag code={entity.country} className="h-3 w-4" />
                      <span>
                        {entity.country} • <strong className="text-cyan-300">{entity.mentionCount}</strong> mentions
                      </span>
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-white">{entity.name}</h2>
                  {entity.aliases?.length > 0 && (
                    <p className="mt-1 text-xs text-slate-400">Aliases: {entity.aliases.join(", ")}</p>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-800 pt-3">
                  <div className="flex items-center gap-3 text-xs">
                    {entity.officialUrl && (
                      <a
                        href={entity.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Official Site
                      </a>
                    )}
                    {entity.githubUrl && (
                      <a
                        href={entity.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-slate-300 hover:text-white"
                      >
                        <Github className="h-3.5 w-3.5" />
                        GitHub
                      </a>
                    )}
                  </div>

                  {entity.status === "discovered" && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busySlug === entity.slug}
                          onClick={() => reviewEntity(entity, "approve")}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/30"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busySlug === entity.slug}
                          onClick={() => reviewEntity(entity, "dismiss")}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-300"
                        >
                          <X className="h-3.5 w-3.5" />
                          Dismiss
                        </button>
                      </div>
                      {trackedOptions.length > 0 && (
                        <div className="flex items-center gap-1.5">
                          <select
                            value={mergeTargetBySlug[entity.slug] ?? ""}
                            onChange={(e) =>
                              setMergeTargetBySlug((prev) => ({
                                ...prev,
                                [entity.slug]: e.target.value,
                              }))
                            }
                            className="flex-1 rounded-lg border border-slate-700 bg-surface-950 px-2 py-1 text-[11px] text-slate-200"
                          >
                            <option value="">Merge alias into...</option>
                            {trackedOptions.map((opt) => (
                              <option key={opt.slug} value={opt.slug}>
                                {opt.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!mergeTargetBySlug[entity.slug] || busySlug === entity.slug}
                            onClick={() => reviewEntity(entity, "merge")}
                            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40"
                          >
                            <GitMerge className="h-3 w-3" />
                            Merge
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
