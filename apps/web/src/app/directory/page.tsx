"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Code2,
  Compass,
  Cpu,
  ExternalLink,
  Github,
  LayoutGrid,
  Layers,
  Palette,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  Tag,
  Video,
  Wand2,
} from "lucide-react";
import { CountryFlag } from "@/components/CountryFlag";
import { Navbar } from "@/components/Navbar";
import type { DirectoryEntry, DirectoryResponse } from "@/lib/types";
import { API_BASE_URL } from "@/lib/format";

const CATEGORY_TABS = [
  { id: "", label: "All Tools & Models", icon: Compass },
  { id: "india-ai", label: "India AI", icon: Sparkles },
  { id: "ai-model", label: "Frontier Models", icon: Cpu },
  { id: "open-weight-model", label: "Open-Weight", icon: Layers },
  { id: "coding-ide", label: "Coding IDEs", icon: Code2 },
  { id: "vibe-coding-web", label: "Vibe-Coding Sites", icon: Wand2 },
  { id: "ai-design", label: "AI Design & UI", icon: Palette },
  { id: "image-video-audio", label: "Image / Video / Audio", icon: Video },
  { id: "agents-mcp-rag", label: "Agents / MCP / RAG", icon: Layers },
  { id: "research-search", label: "Search & Research", icon: Search },
] as const;

const PRICING_FILTERS = [
  { id: "", label: "All Pricing" },
  { id: "free", label: "Free" },
  { id: "open-source", label: "Open-Source" },
  { id: "freemium", label: "Freemium" },
  { id: "api-usage", label: "API Pay-per-use" },
  { id: "paid", label: "Paid" },
] as const;

function pricingBadgeStyle(model: DirectoryEntry["pricingModel"]): string {
  switch (model) {
    case "free":
    case "open-source":
      return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40";
    case "freemium":
      return "bg-cyan-500/15 text-cyan-300 ring-cyan-500/40";
    case "api-usage":
      return "bg-indigo-500/15 text-indigo-300 ring-indigo-500/40";
    case "paid":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/40";
  }
}

export default function AiDirectoryPage() {
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [category, setCategory] = useState("");
  const [pricingModel, setPricingModel] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "compare">("grid");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  function toggleCompareId(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 6 ? [...prev, id] : prev
    );
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (category) params.set("category", category);
      if (pricingModel) params.set("pricingModel", pricingModel);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`${API_BASE_URL}/api/directory?${params.toString()}`);
      if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load AI directory");
    } finally {
      setLoading(false);
    }
  }, [category, pricingModel, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const comparedItems = useMemo(
    () => (selectedIds.length > 0 ? items.filter((i) => selectedIds.includes(i.id)) : items),
    [items, selectedIds]
  );

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Hero Banner */}
        <section className="mb-6 rounded-2xl border border-cyan-500/20 bg-gradient-to-br from-surface-900 via-surface-900 to-cyan-950/35 p-6 shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/35">
                <Sparkles className="h-3.5 w-3.5" />
                Complete AI Ecosystem Index
              </span>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                AI Models, Coding IDEs, Vibe-Coding &amp; Design Tools
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Every major frontier model, Indian sovereign AI lab, coding IDE, prompt-to-app website, AI UI/graphic design tool, and agent/MCP/RAG framework — with direct official websites and transparent pricing.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="rounded-2xl border border-slate-800 bg-surface-950/80 px-4 py-3 text-center">
                <div className="font-mono text-2xl font-bold text-cyan-300">{data?.total ?? 0}</div>
                <div className="text-[11px] text-slate-400">Tools &amp; Models</div>
              </div>
              <div className="rounded-2xl border border-emerald-500/25 bg-surface-950/80 px-4 py-3 text-center">
                <div className="font-mono text-2xl font-bold text-emerald-300">100%</div>
                <div className="text-[11px] text-slate-400">Links &amp; Pricing</div>
              </div>
            </div>
          </div>

          {/* Search & Pricing Pills */}
          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Cursor, Kiro, Figma AI, Sarvam, DeepSeek, free, $20..."
                className="w-full rounded-xl border border-slate-700 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {PRICING_FILTERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPricingModel(p.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    pricingModel === p.id
                      ? "bg-emerald-500 text-slate-950"
                      : "border border-slate-800 bg-surface-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {p.label}
                </button>
              ))}

              <div className="ml-auto inline-flex rounded-xl border border-slate-800 bg-surface-950 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    viewMode === "grid" ? "bg-cyan-500 text-slate-950" : "text-slate-300 hover:text-white"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" /> Cards
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("compare")}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    viewMode === "compare" ? "bg-cyan-500 text-slate-950" : "text-slate-300 hover:text-white"
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Compare Table{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Category Filter Bar */}
        <div className="mb-5 flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = category === tab.id;
            const count = tab.id ? data?.categoryCounts?.[tab.id] : data?.total;
            return (
              <button
                key={tab.id || "all"}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/45"
                    : "border border-slate-800/80 bg-surface-900/75 text-slate-300 hover:border-slate-700 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {count !== undefined && (
                  <span className="rounded-full bg-black/30 px-1.5 py-0.5 font-mono text-[10px]">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Cards Grid */}
        {error && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <span>Unable to load AI Tools directory: {error}</span>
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
            {Array.from({ length: 9 }).map((_, idx) => (
              <div key={idx} className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-surface-900" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-surface-900/80 p-10 text-center text-sm text-slate-400">
            No AI tools match your current filter. Try clearing the search or pricing filter.
          </div>
        ) : viewMode === "compare" ? (
          <div className="space-y-3">
            {selectedIds.length > 0 && (
              <div className="flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-950/25 px-4 py-2 text-xs text-cyan-200">
                <span>Comparing {comparedItems.length} pinned tools side-by-side</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="font-semibold text-cyan-300 hover:underline"
                >
                  Show all ({items.length})
                </button>
              </div>
            )}
            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-surface-900/90 backdrop-blur-sm">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-surface-950/80 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Tool / Model</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Pricing Tier</th>
                    <th className="px-4 py-3">Pricing &amp; Free Tier Breakdown</th>
                    <th className="px-4 py-3">Best For</th>
                    <th className="px-4 py-3">Links</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {comparedItems.map((tool) => (
                    <tr key={tool.id} className="hover:bg-slate-800/35">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <CountryFlag code={tool.country} className="h-3 w-4" />
                          <a
                            href={tool.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-white hover:text-cyan-300 hover:underline"
                          >
                            {tool.name}
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
                          {tool.category}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ring-1 ${pricingBadgeStyle(tool.pricingModel)}`}
                        >
                          {tool.pricingModel}
                        </span>
                      </td>
                      <td className="max-w-xs px-4 py-3 font-mono text-[11px] text-emerald-200">
                        {tool.pricingDetails}
                      </td>
                      <td className="max-w-sm px-4 py-3 text-slate-300">{tool.tagline}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <a
                            href={tool.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg bg-cyan-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-cyan-400"
                          >
                            Visit
                          </a>
                          {tool.docsUrl && (
                            <a
                              href={tool.docsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-300 hover:text-white"
                            >
                              Docs
                            </a>
                          )}
                          {tool.githubUrl && (
                            <a
                              href={tool.githubUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-300 hover:text-white"
                            >
                              GitHub
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {items.map((tool) => (
              <article
                key={tool.id}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-surface-900/85 p-5 backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:border-cyan-500/45 hover:shadow-xl hover:shadow-cyan-950/30"
              >
                <div>
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-slate-400 hover:text-cyan-300">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(tool.id)}
                          onChange={() => toggleCompareId(tool.id)}
                          className="rounded border-slate-600 bg-surface-950"
                        />
                        Compare
                      </label>
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                        {tool.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <CountryFlag code={tool.country} className="h-3 w-4" /> {tool.country}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ring-1 ${pricingBadgeStyle(tool.pricingModel)}`}
                      >
                        {tool.pricingModel}
                      </span>
                    </div>
                  </div>

                  <h2 className="text-lg font-bold text-white group-hover:text-cyan-200">
                    <a href={tool.website} target="_blank" rel="noopener noreferrer" className="hover:underline">
                      {tool.name}
                    </a>
                  </h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{tool.tagline}</p>

                  {/* Pricing Box */}
                  <div className="mt-3.5 rounded-xl border border-emerald-500/20 bg-surface-950/80 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      <Tag className="h-3 w-3" /> Pricing
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-slate-200">{tool.pricingDetails}</p>
                  </div>

                  {/* Tags */}
                  {tool.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {tool.tags.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSearch(t)}
                          className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400 hover:bg-cyan-500/20 hover:text-cyan-200"
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Direct Action Links */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-3.5 text-xs font-semibold">
                  <a
                    href={tool.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-2 text-slate-950 transition hover:bg-cyan-400"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Website
                  </a>
                  {tool.docsUrl && (
                    <a
                      href={tool.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-slate-200 hover:border-slate-500 hover:text-white"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Docs
                    </a>
                  )}
                  {tool.githubUrl && (
                    <a
                      href={tool.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-slate-200 hover:border-slate-500 hover:text-white"
                    >
                      <Github className="h-3.5 w-3.5" />
                      GitHub
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
