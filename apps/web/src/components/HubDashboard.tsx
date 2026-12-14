"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  Bookmark,
  Calendar,
  Check,
  Copy,
  Cpu,
  Download,
  Filter,
  Flame,
  Globe,
  Plus,
  RefreshCw,
  Rocket,
  Rss,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { CountryFlag } from "./CountryFlag";
import { Navbar } from "./Navbar";
import { StoryCard } from "./StoryCard";
import { StoryDetailModal } from "./StoryDetailModal";
import { SubmitLinkModal } from "./SubmitLinkModal";
import type { ItemsResponse, StatsResponse, StoryItem, WatchlistItem } from "@/lib/types";
import {
  API_BASE_URL,
  CATEGORIES,
  formatViewerDateTime,
  getViewerTimezone,
  LANGUAGE_LABELS,
  SOURCE_TYPES,
} from "@/lib/format";

type ViewMode = "all" | "today" | "week" | "trending" | "models" | "launches" | "watchlist" | "saved";

const SAVED_STORAGE_KEY = "pulseai_hub_saved_items_v1";

export function HubDashboard() {
  const [section, setSection] = useState<"ai" | "startups">("ai");
  const [regionMode, setRegionMode] = useState<"india" | "global">("india");
  const [view, setView] = useState<ViewMode>("all");

  // Filters
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [country, setCountry] = useState("");
  const [language, setLanguage] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [minScore, setMinScore] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [aiStartupsOnly, setAiStartupsOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);

  // Data
  const [items, setItems] = useState<StoryItem[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [breakingItems, setBreakingItems] = useState<StoryItem[]>([]);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  // Saved bookmarks & Custom Keyword Watchlist
  const [savedItems, setSavedItems] = useState<StoryItem[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [newWatchKeyword, setNewWatchKeyword] = useState("");
  const [showWatchlistBar, setShowWatchlistBar] = useState(false);

  // Live SSE
  const [sseConnected, setSseConnected] = useState(false);
  const [pendingUpdates, setPendingUpdates] = useState<StoryItem[]>([]);

  // Modals & Alerts
  const [submitOpen, setSubmitOpen] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<StoryItem | null>(null);
  const [viewerTz, setViewerTz] = useState("Asia/Kolkata");
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const toggleDesktopAlerts = useCallback(async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      return;
    }
    if (typeof window !== "undefined" && "Notification" in window) {
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        setAlertsEnabled(true);
      }
    }
  }, [alertsEnabled]);

  const copyMarkdownBrief = useCallback(async () => {
    const top = (view === "saved" ? savedItems : items).slice(0, 10);
    if (top.length === 0) return;
    const lines = [
      `# PulseAI Hub — ${section.toUpperCase()} Brief (${regionMode === "india" ? "For India" : "Global"})`,
      "",
      ...top.map(
        (i, idx) =>
          `${idx + 1}. **${i.title}** (${i.sourceName} • ${i.relevanceScore}/10)\n   ${i.summary}\n   Source: ${i.url}${
            i.officialLinks?.officialUrl ? ` | Official: ${i.officialLinks.officialUrl}` : ""
          }`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2500);
    } catch {
      // ignore clipboard restrictions
    }
  }, [items, savedItems, view, section, regionMode]);

  const exportSavedJson = useCallback(() => {
    if (savedItems.length === 0) return;
    const blob = new Blob([JSON.stringify(savedItems, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pulseai-hub-saved-items.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [savedItems]);

  useEffect(() => {
    setViewerTz(getViewerTimezone());
    try {
      const raw = localStorage.getItem(SAVED_STORAGE_KEY);
      if (raw) setSavedItems(JSON.parse(raw));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const savedIds = useMemo(() => new Set(savedItems.map((i) => i.id)), [savedItems]);

  const activeFilterCount = useMemo(() => {
    return [category, country, language, sourceType, minScore, dateFrom, dateTo, aiStartupsOnly ? "1" : ""]
      .filter(Boolean)
      .length;
  }, [category, country, language, sourceType, minScore, dateFrom, dateTo, aiStartupsOnly]);

  const toggleSave = useCallback((item: StoryItem) => {
    setSavedItems((prev) => {
      const exists = prev.some((p) => p.id === item.id);
      const next = exists ? prev.filter((p) => p.id !== item.id) : [item, ...prev];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, []);

  const fetchFeed = useCallback(async () => {
    if (view === "saved") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setApiError(null);

    try {
      const params = new URLSearchParams();
      params.set("mode", regionMode);
      params.set("page", String(page));
      params.set("limit", "24");

      if (view !== "models" && view !== "launches" && view !== "trending" && view !== "watchlist") {
        params.set("section", section);
      }
      if (view === "today" || view === "week" || view === "models" || view === "launches") {
        params.set("view", view);
      }
      if (view === "watchlist") {
        params.set("watchlistOnly", "true");
      }
      if (category) params.set("category", category);
      if (country) params.set("country", country);
      if (language) params.set("language", language);
      if (sourceType) params.set("sourceType", sourceType);
      if (minScore) params.set("minScore", minScore);
      if (dateFrom) params.set("from", dateFrom);
      if (dateTo) params.set("to", dateTo);
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (section === "startups" && aiStartupsOnly) params.set("isAiStartup", "true");

      const res = await fetch(`${API_BASE_URL}/api/items?${params.toString()}`);
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data: ItemsResponse = await res.json();
      setItems(data.items);
      setTotalPages(Math.max(1, data.pagination.totalPages));
      setTotalCount(data.pagination.total);
    } catch (err) {
      setApiError(
        err instanceof Error
          ? `${err.message}. Ensure the API server (${API_BASE_URL}) is running.`
          : "Failed to load feed."
      );
    } finally {
      setLoading(false);
    }
  }, [
    section,
    regionMode,
    view,
    category,
    country,
    language,
    sourceType,
    minScore,
    dateFrom,
    dateTo,
    debouncedSearch,
    aiStartupsOnly,
    page,
  ]);

  const fetchMeta = useCallback(async () => {
    try {
      const [breakingRes, statsRes, watchRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/items?isBreaking=true&limit=6&sort=latest`),
        fetch(`${API_BASE_URL}/api/stats`),
        fetch(`${API_BASE_URL}/api/watchlist`),
      ]);
      if (breakingRes.ok) {
        const bData: ItemsResponse = await breakingRes.json();
        setBreakingItems(bData.items);
      }
      if (statsRes.ok) {
        const sData: StatsResponse = await statsRes.json();
        setStats(sData);
      }
      if (watchRes.ok) {
        const wData = (await watchRes.json()) as { items: WatchlistItem[] };
        setWatchlist(wData.items ?? []);
      }
    } catch {
      // non-blocking
    }
  }, []);

  const addWatchKeyword = useCallback(async () => {
    const kw = newWatchKeyword.trim();
    if (kw.length < 2) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keyword: kw }),
      });
      if (res.ok) {
        setNewWatchKeyword("");
        await fetchMeta();
        if (view === "watchlist") await fetchFeed();
      }
    } catch {
      // ignore
    }
  }, [newWatchKeyword, fetchMeta, fetchFeed, view]);

  const removeWatchKeyword = useCallback(
    async (id: string) => {
      try {
        await fetch(`${API_BASE_URL}/api/watchlist/${id}`, { method: "DELETE" });
        await fetchMeta();
        if (view === "watchlist") await fetchFeed();
      } catch {
        // ignore
      }
    },
    [fetchMeta, fetchFeed, view]
  );

  const getMatchedWatchKeywords = useCallback(
    (item: StoryItem): string[] => {
      if (watchlist.length === 0) return [];
      const hay = `${item.title} ${item.summary} ${item.tags.join(" ")}`.toLowerCase();
      return watchlist
        .filter((w) => (!w.section || w.section === item.section) && hay.includes(w.keyword.toLowerCase()))
        .map((w) => w.keyword);
    },
    [watchlist]
  );

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  useEffect(() => {
    fetchMeta();
  }, [fetchMeta]);

  // Live SSE updates with "N new updates" banner
  useEffect(() => {
    const es = new EventSource(`${API_BASE_URL}/api/stream`);
    es.addEventListener("connected", () => setSseConnected(true));
    es.addEventListener("new_items", (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as { items: StoryItem[] };
        if (payload.items?.length) {
          setPendingUpdates((prev) => {
            const existingIds = new Set(prev.map((i) => i.id));
            const uniqueNew = payload.items.filter((i) => !existingIds.has(i.id));
            return [...uniqueNew, ...prev];
          });
        }
      } catch {
        // ignore parse errors
      }
    });
    es.addEventListener("breaking_item", (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as { items: StoryItem[] };
        if (payload.items?.length) {
          setBreakingItems((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...payload.items.filter((i) => !seen.has(i.id)), ...prev].slice(0, 6);
          });
          if (alertsEnabled && typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            const first = payload.items[0];
            new Notification(`PulseAI Breaking [${first.section.toUpperCase()}]`, {
              body: first.title,
            });
          }
        }
      } catch {
        // ignore
      }
    });
    es.onerror = () => setSseConnected(false);

    return () => {
      es.close();
    };
  }, [alertsEnabled]);

  function applyPendingUpdates() {
    setItems((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      const fresh = pendingUpdates.filter((p) => !seen.has(p.id));
      return [...fresh, ...prev];
    });
    setPendingUpdates([]);
    fetchMeta();
  }

  function resetFilters() {
    setSearch("");
    setCategory("");
    setCountry("");
    setLanguage("");
    setSourceType("");
    setMinScore("");
    setDateFrom("");
    setDateTo("");
    setAiStartupsOnly(false);
    setPage(1);
  }

  const displayedItems = view === "saved" ? savedItems : items;
  const budgetPct = stats
    ? Math.min(100, Math.round((stats.llmBudget.spentUsd / Math.max(0.01, stats.llmBudget.capUsd)) * 100))
    : 0;

  return (
    <div className="min-h-screen text-slate-100">
      {/* Breaking News Strip */}
      <div className="border-b border-rose-500/25 bg-gradient-to-r from-rose-950/75 via-surface-900/95 to-amber-950/50 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center gap-3 overflow-x-auto px-4 py-2 text-xs">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-bold uppercase tracking-wider text-rose-300 ring-1 ring-rose-500/40">
            <Flame className="h-3.5 w-3.5 animate-pulse" />
            Breaking
          </span>
          {breakingItems.length > 0 ? (
            <div className="flex items-center gap-6 whitespace-nowrap">
              {breakingItems.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedDetail(b)}
                  className="inline-flex items-center gap-1.5 text-left text-slate-100 transition hover:text-amber-300"
                >
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-amber-300">
                    {b.section}
                  </span>
                  <span className="font-medium">{b.title}</span>
                </button>
              ))}
            </div>
          ) : (
            <span className="text-slate-300">
              Tracking global AI labs, IndiaAI, and startup launches live • Viewer TZ:{" "}
              <span className="font-mono text-cyan-300">{viewerTz}</span>
            </span>
          )}
        </div>
      </div>

      <Navbar
        sseConnected={sseConnected}
        onOpenSubmit={() => setSubmitOpen(true)}
        alertsEnabled={alertsEnabled}
        onToggleAlerts={toggleDesktopAlerts}
      />

      {/* Live SSE "N new updates" Banner */}
      {pendingUpdates.length > 0 && (
        <div className="sticky top-[65px] z-30 flex justify-center px-4 pt-3">
          <button
            type="button"
            onClick={applyPendingUpdates}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-teal-300 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-cyan-500/30 transition hover:scale-105"
          >
            <Bell className="h-3.5 w-3.5" />
            {pendingUpdates.length} new {pendingUpdates.length === 1 ? "update" : "updates"} — Click to load
          </button>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Sleek Live Intelligence KPI Strip */}
        {stats && (
          <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-800/80 bg-surface-900/75 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Live Intelligence</span>
                <Zap className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-white">{stats.counts.totalItems}</span>
                <span className="text-xs font-medium text-emerald-400">
                  +{stats.counts.last24hCount} in 24h
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-surface-900/75 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between text-xs text-amber-200/80">
                <span className="inline-flex items-center gap-1.5">
                  <CountryFlag code="IN" className="h-3 w-4" /> Tier 1 India Pulse
                </span>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  Boosted
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-amber-300">{stats.counts.indiaCount}</span>
                <span className="text-xs text-slate-400">National + BLR/HYD/TN/MH</span>
              </div>
            </div>

            <div className="rounded-2xl border border-violet-500/20 bg-surface-900/75 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between text-xs text-violet-200/80">
                <span>AI Startups Flagged</span>
                <Sparkles className="h-4 w-4 text-violet-400" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold text-violet-300">
                  {stats.counts.aiStartupsCount}
                </span>
                <span className="text-xs text-slate-400">of {stats.counts.startupsCount} startups</span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800/80 bg-surface-900/75 p-4 backdrop-blur-sm">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>LLM Engine &amp; Discovery</span>
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-cyan-300 ring-1 ring-cyan-500/35">
                  {stats.llmProvider?.provider || "local"}
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-white" title={stats.llmProvider?.cheapModel}>
                  ${stats.llmBudget.spentUsd.toFixed(2)}{" "}
                  <span className="font-normal text-slate-400">/ ${stats.llmBudget.capUsd.toFixed(2)}</span>
                </span>
                {stats.counts.discoveredEntitiesCount > 0 && (
                  <Link
                    href="/entities"
                    className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/25"
                  >
                    {stats.counts.discoveredEntitiesCount} new entities →
                  </Link>
                )}
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all"
                  style={{ width: `${Math.max(4, budgetPct)}%` }}
                />
              </div>
            </div>
          </section>
        )}

        {/* Primary Controls: Section Tabs + India/Global Toggle + Search */}
        <section className="mb-5 flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-surface-900/85 p-4 shadow-lg shadow-black/20 backdrop-blur-md lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* AI / Startups Tabs */}
            <div className="inline-flex rounded-xl bg-surface-950 p-1 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => {
                  setSection("ai");
                  if (view === "launches" || view === "saved") setView("all");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${
                  section === "ai" && view !== "launches" && view !== "saved"
                    ? "bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 shadow-md shadow-cyan-500/20"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Cpu className="h-4 w-4" />
                AI
                {stats && (
                  <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                    {stats.counts.aiCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSection("startups");
                  if (view === "models" || view === "saved") setView("all");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${
                  section === "startups" && view !== "models" && view !== "saved"
                    ? "bg-gradient-to-r from-emerald-400 to-teal-400 text-slate-950 shadow-md shadow-emerald-500/20"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Rocket className="h-4 w-4" />
                Startups
                {stats && (
                  <span className="rounded-full bg-black/20 px-1.5 py-0.5 font-mono text-[11px]">
                    {stats.counts.startupsCount}
                  </span>
                )}
              </button>
            </div>

            {/* For India / Global Toggle */}
            <div className="inline-flex rounded-xl bg-surface-950 p-1 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRegionMode("india");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  regionMode === "india"
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <CountryFlag code="IN" className="h-3.5 w-5" />
                For India
              </button>
              <button
                type="button"
                onClick={() => {
                  setRegionMode("global");
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                  regionMode === "global"
                    ? "bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Global
              </button>
            </div>
          </div>

          {/* Search + Filter Toggle */}
          <div className="flex flex-1 items-center gap-2 lg:max-w-md">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search models, startups, MCP, RAG, Bengaluru..."
                className="w-full rounded-xl border border-slate-700/80 bg-surface-950 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 transition focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500/40"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((s) => !s)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                showFilters || activeFilterCount > 0
                  ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-200"
                  : "border-slate-700 bg-surface-950 text-slate-300 hover:border-slate-500"
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-cyan-400 px-1.5 py-0.2 font-mono text-[10px] font-bold text-slate-950">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>
        </section>

        {/* Views Navigation Strip */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "Top Ranked", icon: Sparkles },
                { id: "today", label: "Today", icon: Calendar },
                { id: "week", label: "This Week", icon: Calendar },
                { id: "trending", label: "Trending", icon: TrendingUp },
                { id: "models", label: "Models Timeline", icon: Cpu },
                { id: "launches", label: "Launches & Funding", icon: Rocket },
                { id: "watchlist", label: `Watchlist (${watchlist.length})`, icon: Target },
                { id: "saved", label: `Saved (${savedItems.length})`, icon: Bookmark },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setView(tab.id);
                    if (tab.id === "watchlist") setShowWatchlistBar(true);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-slate-800/95 text-cyan-200 ring-1 ring-cyan-500/40"
                      : "text-slate-400 hover:bg-slate-900/80 hover:text-slate-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="hidden font-mono text-[11px] sm:inline">TZ: {viewerTz}</span>
            <button
              type="button"
              onClick={() => setShowWatchlistBar((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 transition ${
                showWatchlistBar || watchlist.length > 0
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  : "border-slate-800 bg-surface-900 text-slate-300 hover:border-slate-600"
              }`}
            >
              <Target className="h-3.5 w-3.5" />
              Watchlist
            </button>
            <a
              href={`${API_BASE_URL}/api/feed.rss?mode=${regionMode}&section=${section}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Open live RSS 2.0 feed for Notion, n8n, Zapier, or RSS readers"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface-900 px-3 py-1.5 text-slate-300 transition hover:border-orange-500/40 hover:text-orange-300"
            >
              <Rss className="h-3.5 w-3.5" />
              RSS
            </a>
            <button
              type="button"
              onClick={copyMarkdownBrief}
              title="Copy top 10 stories as Markdown brief"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface-900 px-3 py-1.5 text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200"
            >
              {copiedBrief ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedBrief ? "Copied!" : "Copy Brief"}
            </button>
            {view === "saved" && savedItems.length > 0 && (
              <button
                type="button"
                onClick={exportSavedJson}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface-900 px-3 py-1.5 text-slate-300 transition hover:border-amber-500/40 hover:text-amber-200"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                fetchFeed();
                fetchMeta();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-surface-900 px-3 py-1.5 text-slate-300 transition hover:border-slate-600 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        {/* Custom Keyword Watchlist Bar */}
        {(showWatchlistBar || view === "watchlist") && (
          <section className="mb-5 rounded-2xl border border-amber-500/25 bg-surface-900/90 p-4 backdrop-blur-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-200">
                  <Target className="h-4 w-4 text-amber-400" />
                  Custom Keyword Watchlist &amp; Alerts
                </h2>
                <p className="text-[11px] text-slate-400">
                  Add keywords (e.g. Bengaluru hackathon, free API, MCP, Sarvam, Series A). Matching stories are highlighted automatically and fire Telegram/desktop alerts.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addWatchKeyword();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={newWatchKeyword}
                  onChange={(e) => setNewWatchKeyword(e.target.value)}
                  placeholder="Add keyword..."
                  className="rounded-xl border border-slate-700 bg-surface-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </form>
            </div>

            <div className="flex flex-wrap gap-2">
              {watchlist.length === 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span>Quick suggestions:</span>
                  {["Bengaluru", "MCP", "Sarvam", "open-weight", "Series A"].map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={async () => {
                        await fetch(`${API_BASE_URL}/api/watchlist`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ keyword: kw }),
                        });
                        await fetchMeta();
                        if (view === "watchlist") await fetchFeed();
                      }}
                      className="rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1 text-[11px] text-slate-300 hover:border-amber-500/40 hover:text-amber-200"
                    >
                      + {kw}
                    </button>
                  ))}
                </div>
              ) : (
                watchlist.map((w) => (
                  <span
                    key={w.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-200"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSearch(w.keyword);
                        setView("all");
                      }}
                      className="hover:underline"
                    >
                      🎯 {w.keyword}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeWatchKeyword(w.id)}
                      className="rounded-full p-0.5 text-amber-300/70 hover:bg-amber-500/20 hover:text-white"
                      aria-label={`Remove ${w.keyword}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))
              )}
            </div>
          </section>
        )}

        {/* Collapsible Filter Panel */}
        {showFilters && (
          <section className="mb-5 grid grid-cols-2 gap-3 rounded-2xl border border-slate-800 bg-surface-900/90 p-4 backdrop-blur-sm sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Category</label>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Country</label>
              <select
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All countries</option>
                <option value="IN">IN — India (Tier 1)</option>
                <option value="CN">CN — China (Tier 2)</option>
                <option value="SG">SG — Singapore (Tier 2)</option>
                <option value="JP">JP — Japan (Tier 2)</option>
                <option value="KR">KR — South Korea (Tier 2)</option>
                <option value="AE">AE — UAE (Tier 2)</option>
                <option value="US">US — United States</option>
                <option value="GB">GB — United Kingdom</option>
                <option value="FR">FR — France</option>
                <option value="GLOBAL">Global</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Language</label>
              <select
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All languages</option>
                {Object.entries(LANGUAGE_LABELS).map(([code, label]) => (
                  <option key={code} value={code}>
                    {label} ({code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Source Type</label>
              <select
                value={sourceType}
                onChange={(e) => {
                  setSourceType(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All sources</option>
                {SOURCE_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Min Score</label>
              <select
                value={minScore}
                onChange={(e) => {
                  setMinScore(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">Any score</option>
                <option value="5">5+ / 10</option>
                <option value="7">7+ / 10</option>
                <option value="8">8+ / 10</option>
                <option value="9">9+ / 10</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Date From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">Date To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-700 bg-surface-950 px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            {section === "startups" && (
              <div className="flex items-end">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-200">
                  <input
                    type="checkbox"
                    checked={aiStartupsOnly}
                    onChange={(e) => {
                      setAiStartupsOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="rounded border-slate-600 bg-surface-950"
                  />
                  AI Startups only
                </label>
              </div>
            )}

            <div className="flex items-end">
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <Filter className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </section>
        )}

        {/* Trending Insights Panel */}
        {view === "trending" && stats && (
          <section className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-surface-900/85 p-4 backdrop-blur-sm">
              <h2 className="mb-3 text-sm font-bold text-cyan-300">Most Mentioned Entities (7d)</h2>
              <div className="space-y-2">
                {stats.trends.mostMentionedEntities.length > 0 ? (
                  stats.trends.mostMentionedEntities.slice(0, 8).map((e) => (
                    <div key={e.name} className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(e.name);
                          setView("all");
                        }}
                        className="font-medium text-slate-200 hover:text-cyan-300 hover:underline"
                      >
                        {e.name}
                      </button>
                      <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono font-semibold text-cyan-300">
                        {e.count}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">Trends populate automatically as weekly stories accumulate.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-surface-900/85 p-4 backdrop-blur-sm">
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-amber-300">
                <CountryFlag code="IN" className="h-3.5 w-5" /> India Top Entities (7d)
              </h2>
              <div className="space-y-2">
                {stats.trends.indiaTopEntities.length > 0 ? (
                  stats.trends.indiaTopEntities.slice(0, 8).map((e) => (
                    <div key={e.name} className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setSearch(e.name);
                          setView("all");
                        }}
                        className="font-medium text-slate-200 hover:text-amber-300 hover:underline"
                      >
                        {e.name}
                      </button>
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono font-semibold text-amber-300">
                        {e.count}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">No India entity spikes recorded yet.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/20 bg-surface-900/85 p-4 backdrop-blur-sm">
              <h2 className="mb-3 text-sm font-bold text-emerald-300">Rising Topics (WoW)</h2>
              <div className="flex flex-wrap gap-2">
                {stats.trends.risingTopics.length > 0 ? (
                  stats.trends.risingTopics.slice(0, 10).map((t) => (
                    <button
                      key={t.tag}
                      type="button"
                      onClick={() => {
                        setSearch(t.tag);
                        setView("all");
                      }}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200 transition hover:bg-emerald-500/20"
                    >
                      #{t.tag} <span className="font-mono font-bold">+{t.growthPct}%</span>
                    </button>
                  ))
                ) : (
                  <p className="text-xs text-slate-500">Rising topics appear after weekly snapshots run.</p>
                )}
              </div>
            </div>
          </section>
        )}

        {/* API Error */}
        {apiError && (
          <div className="mb-5 rounded-2xl border border-rose-500/30 bg-rose-950/35 p-4 text-sm text-rose-200">
            <p className="font-semibold">Unable to fetch feed</p>
            <p className="mt-1 text-xs text-rose-300/90">{apiError}</p>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-64 animate-pulse rounded-2xl border border-slate-800 bg-surface-900/70 p-4"
              />
            ))}
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-surface-900/70 p-12 text-center">
            <p className="text-base font-semibold text-white">
              {view === "saved" ? "No saved items yet" : "No stories match your current filters"}
            </p>
            <p className="mt-1.5 text-xs text-slate-400">
              {view === "saved"
                ? "Click the bookmark icon on any story card to keep it in your reading list."
                : "Try resetting filters or switch between AI and Startups tabs."}
            </p>
          </div>
        ) : view === "models" ? (
          /* Models Timeline Chronological View */
          <div className="relative space-y-5 border-l-2 border-cyan-500/40 pl-6">
            {displayedItems.map((item) => (
              <div key={item.id} className="relative">
                <span className="absolute -left-[31px] top-5 h-3.5 w-3.5 rounded-full border-2 border-cyan-400 bg-surface-950 shadow shadow-cyan-400/50" />
                <div className="mb-1.5 font-mono text-xs font-semibold text-cyan-300">
                  {formatViewerDateTime(item.publishedAt, viewerTz)} ({viewerTz})
                </div>
                <StoryCard
                  item={item}
                  isSaved={savedIds.has(item.id)}
                  onToggleSave={toggleSave}
                  onOpenDetail={setSelectedDetail}
                  matchedKeywords={getMatchedWatchKeywords(item)}
                  onSelectTag={(t) => {
                    setSearch(t);
                    setView("all");
                  }}
                />
              </div>
            ))}
          </div>
        ) : (
          /* Standard Responsive Cards Grid */
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {displayedItems.map((item) => (
              <StoryCard
                key={item.id}
                item={item}
                isSaved={savedIds.has(item.id)}
                onToggleSave={toggleSave}
                onOpenDetail={setSelectedDetail}
                matchedKeywords={getMatchedWatchKeywords(item)}
                onSelectTag={(t) => {
                  setSearch(t);
                  setPage(1);
                }}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {view !== "saved" && totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-400">
            <span>
              Page <strong className="text-slate-200">{page}</strong> of{" "}
              <strong className="text-slate-200">{totalPages}</strong> ({totalCount} items)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:bg-slate-800 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </main>

      <SubmitLinkModal open={submitOpen} onClose={() => setSubmitOpen(false)} />
      <StoryDetailModal item={selectedDetail} onClose={() => setSelectedDetail(null)} />
    </div>
  );
}
