"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  ExternalLink,
  IndianRupee,
  MapPin,
  Mic,
  RefreshCw,
  Rocket,
  Search,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { CountryFlag } from "@/components/CountryFlag";
import { Navbar } from "@/components/Navbar";
import { StoryCard } from "@/components/StoryCard";
import { StoryDetailModal } from "@/components/StoryDetailModal";
import type { BengaluruEntry, BengaluruResponse, StoryItem } from "@/lib/types";
import { API_BASE_URL } from "@/lib/format";
import { useSavedItems } from "@/lib/saved";

const EVENT_TYPE_TABS = [
  { id: "", label: "All Bengaluru" },
  { id: "techtalk", label: "Tech Talks" },
  { id: "meetup", label: "AI Meetups" },
  { id: "hackathon", label: "Hackathons" },
  { id: "demo-day", label: "Demo Days" },
  { id: "funding-program", label: "Funding & Grants" },
  { id: "conference", label: "Conferences" },
  { id: "startup-hub", label: "Startup Hubs" },
] as const;

const PRICING_TABS = [
  { id: "", label: "Any Pricing" },
  { id: "free", label: "Free Entry" },
  { id: "grant", label: "Grants / Funding" },
  { id: "freemium", label: "Free + Paid" },
  { id: "paid", label: "Paid Ticket" },
] as const;

function pricingPill(type: BengaluruEntry["pricingType"]): string {
  switch (type) {
    case "free":
      return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40";
    case "grant":
      return "bg-amber-500/15 text-amber-300 ring-amber-500/40";
    case "freemium":
      return "bg-cyan-500/15 text-cyan-300 ring-cyan-500/40";
    case "paid":
      return "bg-violet-500/15 text-violet-300 ring-violet-500/40";
  }
}

export default function BengaluruHubPage() {
  const [data, setData] = useState<BengaluruResponse | null>(null);
  const [type, setType] = useState("");
  const [pricingType, setPricingType] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedStory, setSelectedStory] = useState<StoryItem | null>(null);
  const { savedIds, toggleSave } = useSavedItems();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (type) params.set("type", type);
      if (pricingType) params.set("pricingType", pricingType);
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`${API_BASE_URL}/api/bengaluru?${params.toString()}`);
      if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Bengaluru hub");
    } finally {
      setLoading(false);
    }
  }, [type, pricingType, search]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Bengaluru Hero */}
        <section className="mb-6 rounded-2xl border border-amber-500/25 bg-gradient-to-br from-surface-900 via-surface-900 to-amber-950/30 p-6 shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/35">
                <CountryFlag code="IN" className="h-3 w-4" />
                Tier 1 • Silicon Valley of India
              </span>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Bengaluru Startups, Funding, Tech Talks &amp; Events
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Track every Bengaluru AI meetup, tech talk, hackathon, demo day, Karnataka ELEVATE seed grant, VC accelerator (Koramangala, HSR, Indiranagar, Whitefield, IIMB), and live funding round — with direct websites and ticket/grant pricing.
              </p>
            </div>

            {data && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-amber-300">{data.counts.eventsTotal}</div>
                  <div className="text-[11px] text-slate-400">Events &amp; Hubs</div>
                </div>
                <div className="rounded-xl border border-emerald-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-emerald-300">{data.counts.freeEvents}</div>
                  <div className="text-[11px] text-slate-400">Free / Grants</div>
                </div>
                <div className="rounded-xl border border-cyan-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-cyan-300">{data.counts.liveBengaluruStories}</div>
                  <div className="text-[11px] text-slate-400">Live BLR Feed</div>
                </div>
                <div className="rounded-xl border border-violet-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-violet-300">{data.counts.fundingStories}</div>
                  <div className="text-[11px] text-slate-400">Funding News</div>
                </div>
              </div>
            )}
          </div>

          {/* Search & Pricing */}
          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Koramangala, HSR, hackathon, ELEVATE, Series A, free..."
                className="w-full rounded-xl border border-slate-700 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {PRICING_TABS.map((p) => (
                <button
                  key={p.id || "any"}
                  type="button"
                  onClick={() => setPricingType(p.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    pricingType === p.id
                      ? "bg-amber-400 text-slate-950"
                      : "border border-slate-800 bg-surface-950 text-slate-300 hover:border-slate-600"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Event Type Tabs */}
        <div className="mb-6 flex flex-wrap gap-1.5">
          {EVENT_TYPE_TABS.map((t) => (
            <button
              key={t.id || "all"}
              type="button"
              onClick={() => setType(t.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                type === t.id
                  ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/45"
                  : "border border-slate-800 bg-surface-900/75 text-slate-300 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Section 1: Bengaluru Tech Talks, Meetups, Hackathons & Funding Programs */}
        {error && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
            <span>Unable to load Bengaluru ecosystem feed: {error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-100 hover:bg-rose-500/35"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}
        <section className="mb-10">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Mic className="h-5 w-5 text-amber-400" />
              Tech Talks, AI Meetups, Hackathons &amp; Funding Programs
            </h2>
            <span className="text-xs text-slate-400">{data?.events.length ?? 0} listed</span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-56 animate-pulse rounded-2xl border border-slate-800 bg-surface-900" />
              ))}
            </div>
          ) : (data?.events.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-surface-900/70 p-8 text-center text-sm text-slate-400">
              No Bengaluru events match this filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data!.events.map((ev) => (
                <article
                  key={ev.id}
                  className="group flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-surface-900/85 p-5 backdrop-blur-sm transition duration-200 hover:-translate-y-0.5 hover:border-amber-500/45 hover:shadow-xl hover:shadow-amber-950/20"
                >
                  <div>
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium capitalize text-slate-200">
                        {ev.type.replace("-", " ")}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ring-1 ${pricingPill(ev.pricingType)}`}
                      >
                        {ev.pricingType}
                      </span>
                    </div>

                    <h3 className="text-base font-bold text-white group-hover:text-amber-200">
                      <a href={ev.website} target="_blank" rel="noopener noreferrer" className="hover:underline">
                        {ev.name}
                      </a>
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                      <Users className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                      {ev.organizer}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-300">{ev.description}</p>

                    <div className="mt-3 space-y-1.5 text-xs text-slate-300">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span>{ev.area}</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        <span>{ev.schedule}</span>
                      </div>
                    </div>

                    {/* Ticket / Grant Pricing Box */}
                    <div className="mt-3.5 rounded-xl border border-amber-500/20 bg-surface-950/85 px-3 py-2">
                      <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        {ev.pricingType === "grant" ? (
                          <Trophy className="h-3 w-3" />
                        ) : (
                          <IndianRupee className="h-3 w-3" />
                        )}
                        {ev.pricingType === "grant" ? "Funding / Grant" : "Ticket Pricing"}
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-slate-100">{ev.pricingDetails}</p>
                    </div>
                  </div>

                  <div className="mt-4 border-t border-slate-800/80 pt-3">
                    <a
                      href={ev.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-300"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Official Website / Register
                    </a>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Section 2: Live Bengaluru Startups, Funding & Ecosystem Feed */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Rocket className="h-5 w-5 text-emerald-400" />
              Live Bengaluru Startups, All Funding Rounds &amp; Local News
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" /> Auto-updated by Worker
            </span>
          </div>

          {(data?.liveStories.length ?? 0) === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-surface-900/70 p-8 text-center text-sm text-slate-400">
              No live Bengaluru stories yet. Run a worker poll to ingest the latest Bengaluru updates.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data!.liveStories.map((story) => (
                <StoryCard
                  key={story.id}
                  item={story}
                  isSaved={savedIds.has(story.id)}
                  onToggleSave={toggleSave}
                  onOpenDetail={setSelectedStory}
                  onSelectTag={(tag) => setSearch(tag)}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <StoryDetailModal item={selectedStory} onClose={() => setSelectedStory(null)} />
    </div>
  );
}
