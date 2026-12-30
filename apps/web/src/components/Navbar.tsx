"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  BellOff,
  Briefcase,
  Command,
  Compass,
  Cpu,
  Database,
  MapPin,
  PlusCircle,
  Radio,
  RefreshCw,
} from "lucide-react";
import { API_BASE_URL, formatRelativeTime } from "@/lib/format";
import type { WorkerStatusResponse } from "@/lib/types";
import { CommandPalette } from "./CommandPalette";
import { SubmitLinkModal } from "./SubmitLinkModal";

interface NavbarProps {
  sseConnected?: boolean;
  onOpenSubmit?: () => void;
  alertsEnabled?: boolean;
  onToggleAlerts?: () => void;
}

export function Navbar({
  sseConnected,
  onOpenSubmit,
  alertsEnabled,
  onToggleAlerts,
}: NavbarProps) {
  const pathname = usePathname();
  const [worker, setWorker] = useState<WorkerStatusResponse | null>(null);
  const [syncingClick, setSyncingClick] = useState(false);
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [localSubmitOpen, setLocalSubmitOpen] = useState(false);

  const handleOpenSubmit = onOpenSubmit ?? (() => setLocalSubmitOpen(true));

  const loadWorkerStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/worker/status`);
      if (res.ok) setWorker(await res.json());
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    loadWorkerStatus();
    const t = setInterval(loadWorkerStatus, 12_000);
    return () => clearInterval(t);
  }, [loadWorkerStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const triggerSync = useCallback(
    async (tier: "hot" | "all" = "hot") => {
      setSyncingClick(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tier }),
        });
        const data = await res.json();
        setSyncToast(data.message || "Sync queued");
        await loadWorkerStatus();
      } catch {
        setSyncToast("API unreachable");
      } finally {
        setSyncingClick(false);
        setTimeout(() => setSyncToast(null), 4000);
      }
    },
    [loadWorkerStatus]
  );

  const navItems = [
    { href: "/", label: "Live Feed", icon: Radio },
    { href: "/directory", label: "AI Tools & Pricing", icon: Compass },
    { href: "/bengaluru", label: "Bengaluru Hub", icon: MapPin },
    { href: "/jobs", label: "VTU Jobs", icon: Briefcase },
    { href: "/sources", label: "Sources", icon: Activity },
    { href: "/entities", label: "Entities", icon: Database },
  ];

  const isPolling = worker?.status === "polling" || syncingClick;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-surface-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-lg shadow-cyan-500/20">
              <Cpu className="h-5 w-5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-white">PulseAI Hub</span>
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  India First
                </span>
              </div>
              <p className="text-[11px] text-slate-400">24/7 Live AI, IDEs, Design &amp; Bengaluru Startups</p>
            </div>
          </Link>

          <nav className="flex flex-wrap items-center gap-1 sm:gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                    active
                      ? "bg-slate-800 text-cyan-300 ring-1 ring-cyan-500/35"
                      : "text-slate-300 hover:bg-slate-900 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {/* Live Worker Auto-Sync Pill + Manual Sync Now */}
            <button
              type="button"
              onClick={() => triggerSync("hot")}
              title={
                worker?.online
                  ? `24/7 Worker Active (${worker.status}${worker.currentTier ? `: ${worker.currentTier}` : ""}). Last sync: ${
                      worker.lastSyncAt ? formatRelativeTime(worker.lastSyncAt) : "running..."
                    }. Click to sync hot feeds now.`
                  : "Worker status checking — click to queue a sync"
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ring-1 transition ${
                worker?.online
                  ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/35 hover:bg-emerald-500/20"
                  : "bg-slate-800/80 text-slate-300 ring-slate-700 hover:bg-slate-800"
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isPolling ? "animate-spin" : ""}`} />
              <span className="hidden md:inline">
                {isPolling
                  ? `Syncing${worker?.currentTier ? ` (${worker.currentTier})` : ""}...`
                  : worker?.online
                    ? "Auto Live • Sync"
                    : "Sync Now"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/25"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Submit</span>
            </button>

            {onToggleAlerts && (
              <button
                type="button"
                onClick={onToggleAlerts}
                title={alertsEnabled ? "Breaking desktop alerts ON" : "Enable breaking desktop alerts"}
                className={`rounded-lg p-1.5 ring-1 transition ${
                  alertsEnabled
                    ? "bg-amber-500/15 text-amber-300 ring-amber-500/40"
                    : "bg-slate-900 text-slate-400 ring-slate-800 hover:text-white"
                }`}
              >
                {alertsEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              title="Quick Command Palette (Ctrl+K)"
              className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-surface-900 px-2 py-1.5 font-mono text-[11px] text-slate-400 transition hover:border-slate-600 hover:text-white xl:inline-flex"
            >
              <Command className="h-3 w-3" />K
            </button>

            {sseConnected !== undefined && (
              <span
                title={sseConnected ? "Real-time SSE stream connected" : "Reconnecting live stream"}
                className={`hidden items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-bold 2xl:inline-flex ${
                  sseConnected
                    ? "bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/30"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    sseConnected ? "animate-pulse bg-emerald-400" : "bg-slate-500"
                  }`}
                />
                {sseConnected ? "SSE" : "..."}
              </span>
            )}
          </nav>
        </div>

        {syncToast && (
          <div className="border-t border-cyan-500/20 bg-cyan-950/50 px-4 py-1.5 text-center text-xs text-cyan-200">
            {syncToast}
          </div>
        )}
      </header>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onTriggerSync={triggerSync}
        onOpenSubmit={handleOpenSubmit}
      />
      {!onOpenSubmit && (
        <SubmitLinkModal open={localSubmitOpen} onClose={() => setLocalSubmitOpen(false)} />
      )}
    </>
  );
}
