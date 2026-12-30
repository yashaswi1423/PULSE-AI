"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Search, ShieldAlert, Zap } from "lucide-react";
import { CountryFlag } from "@/components/CountryFlag";
import { Navbar } from "@/components/Navbar";
import type { SourcesHealthResponse, WorkerStatusResponse } from "@/lib/types";
import { API_BASE_URL, formatViewerDateTime } from "@/lib/format";

function statusBadge(status: string) {
  switch (status) {
    case "healthy":
      return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40";
    case "degraded":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/40";
    case "failing":
      return "bg-rose-500/15 text-rose-300 ring-rose-500/40";
    case "skipped_tos_or_robots":
      return "bg-violet-500/15 text-violet-300 ring-violet-500/40";
    default:
      return "bg-slate-800 text-slate-400 ring-slate-700";
  }
}

export default function SourcesHealthPage() {
  const [data, setData] = useState<SourcesHealthResponse | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatusResponse | null>(null);
  const [filterTier, setFilterTier] = useState<string>("");
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  async function triggerFullSync(tier: "hot" | "all") {
    setSyncing(true);
    setSyncNotice(`Syncing ${tier} sources...`);
    try {
      const res = await fetch(`${API_BASE_URL}/api/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });
      const json = await res.json();
      setSyncNotice(json.message || "Sync completed");
      await load();
      setTimeout(() => setSyncNotice(null), 6000);
    } catch {
      setSyncNotice("Could not reach API");
    } finally {
      setSyncing(false);
    }
  }

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [res, workerRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/sources/health`),
        fetch(`${API_BASE_URL}/api/worker/status`),
      ]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData(await res.json());
      if (workerRes.ok) {
        setWorkerStatus(await workerRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load source health");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filteredSources =
    data?.sources.filter((s) => {
      if (filterTier && String(s.tier) !== filterTier) return false;
      if (filterStatus && s.status !== filterStatus) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          s.sourceName.toLowerCase().includes(q) ||
          s.type.toLowerCase().includes(q) ||
          s.country.toLowerCase().includes(q) ||
          s.language.toLowerCase().includes(q)
        );
      }
      return true;
    }) ?? [];

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-7xl px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">Sources Health</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              Configured declaratively in <code className="text-cyan-300">config/sources.yaml</code>. Failing or ToS/robots-blocked sources are isolated automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter sources..."
                className="rounded-lg border border-slate-700 bg-surface-900 py-1.5 pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <select
              value={filterTier}
              onChange={(e) => setFilterTier(e.target.value)}
              className="rounded-lg border border-slate-700 bg-surface-900 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Tiers</option>
              <option value="1">Tier 1 — India</option>
              <option value="2">Tier 2 — Asia</option>
              <option value="3">Tier 3 — Global</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-lg border border-slate-700 bg-surface-900 px-3 py-1.5 text-xs text-white"
            >
              <option value="">All Statuses</option>
              <option value="healthy">Healthy</option>
              <option value="degraded">Degraded</option>
              <option value="failing">Failing</option>
              <option value="skipped_tos_or_robots">Skipped ToS/Robots</option>
              <option value="never_run">Never Run</option>
            </select>
            <button
              type="button"
              disabled={syncing}
              onClick={() => triggerFullSync("all")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-500/40 hover:bg-cyan-500/25 disabled:opacity-50"
            >
              {syncing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
              {syncing ? "Syncing..." : `Sync All ${data?.summary.total ?? ""} Now`}
            </button>
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-surface-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Auto-Update Schedule Explainer Banner */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-950/20 px-4 py-3 text-xs text-slate-200">
          <span>
            <strong className="text-emerald-300">24/7 Automatic Polling:</strong>{" "}
            <span className="font-mono text-cyan-300">hot</span> ({workerStatus?.schedules?.hot ?? "Hourly / 10m"}) •{" "}
            <span className="font-mono text-cyan-300">normal</span> ({workerStatus?.schedules?.normal ?? "Hourly / 30m"}) •{" "}
            <span className="font-mono text-cyan-300">slow</span> ({workerStatus?.schedules?.slow ?? "On-Demand / 6h"}) — uses ETag/304 conditional requests &amp; respects robots.txt.
          </span>
          {syncNotice && <span className="font-semibold text-cyan-300">{syncNotice}</span>}
        </div>

        {data && (
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-surface-900/85 p-4 backdrop-blur-sm">
              <div className="text-xs text-slate-400">Total YAML Sources</div>
              <div className="mt-1 font-mono text-2xl font-bold text-white">{data.summary.total}</div>
            </div>
            <div className="rounded-2xl border border-emerald-500/20 bg-surface-900/85 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-1.5 text-xs text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Healthy
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">{data.summary.healthy}</div>
            </div>
            <div className="rounded-2xl border border-amber-500/20 bg-surface-900/85 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-1.5 text-xs text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Degraded / Failing
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-300">{data.summary.degradedOrFailing}</div>
            </div>
            <div className="rounded-2xl border border-violet-500/20 bg-surface-900/85 p-4 backdrop-blur-sm">
              <div className="flex items-center gap-1.5 text-xs text-violet-300">
                <ShieldAlert className="h-3.5 w-3.5" /> Skipped (ToS / Robots)
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-violet-300">{data.summary.skippedTosOrRobots}</div>
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-xs text-rose-200">
            Failed to load source health: {error}
          </div>
        )}

        {loading ? (
          <div className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-surface-900" />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-surface-900/85 backdrop-blur-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-surface-950/75 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Type &amp; Poll</th>
                  <th className="px-4 py-3">Region</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Ingested</th>
                  <th className="px-4 py-3">Last Success</th>
                  <th className="px-4 py-3">Notes / Diagnostics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredSources.map((src) => (
                  <tr key={src.sourceName} className="transition hover:bg-slate-800/35">
                    <td className="px-4 py-3">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-white hover:text-cyan-300 hover:underline"
                      >
                        {src.sourceName}
                      </a>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px]">{src.type}</span>{" "}
                      <span className="text-slate-400">({src.pollInterval})</span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <CountryFlag code={src.country} className="h-3 w-4" />
                        <span>{src.country} • T{src.tier} • {src.language}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${statusBadge(src.status)}`}>
                        {src.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-200">{src.totalItemsIngested}</td>
                    <td className="px-4 py-3 text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatViewerDateTime(src.lastSuccessAt)}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-slate-400">
                      {src.skippedReason ? (
                        <span className="text-violet-300">{src.skippedReason}</span>
                      ) : src.lastError ? (
                        <span className="text-rose-300">{src.lastError}</span>
                      ) : (
                        src.notes || "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
