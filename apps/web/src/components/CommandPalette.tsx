"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Briefcase,
  Compass,
  Database,
  MapPin,
  PlusCircle,
  Radio,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onTriggerSync?: (tier: "hot" | "all") => void;
  onOpenSubmit?: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onTriggerSync,
  onOpenSubmit,
}: CommandPaletteProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  if (!open) return null;

  const actions = [
    {
      id: "feed",
      label: "Go to Live Feed (AI & Startups)",
      hint: "Main real-time dashboard",
      icon: Radio,
      run: () => router.push("/"),
    },
    {
      id: "directory",
      label: "Open AI Tools & Pricing Directory",
      hint: "Models, Coding IDEs, Vibe-Coding & Design tools",
      icon: Compass,
      run: () => router.push("/directory"),
    },
    {
      id: "bengaluru",
      label: "Open Bengaluru Hub",
      hint: "Bengaluru startups, funding, tech talks & grants",
      icon: MapPin,
      run: () => router.push("/bengaluru"),
    },
    {
      id: "jobs",
      label: "Open VTU & Bengaluru Live Jobs Portal",
      hint: "Real-time Tech & Non-Tech roles from 45 official ATS boards + Resume PDF matcher",
      icon: Briefcase,
      run: () => router.push("/jobs"),
    },
    {
      id: "sources",
      label: "Open Sources Health",
      hint: "Monitor all configured YAML sources",
      icon: Activity,
      run: () => router.push("/sources"),
    },
    {
      id: "entities",
      label: "Open Entities & Discovery Review",
      hint: "Approve, merge, or dismiss newly discovered names",
      icon: Database,
      run: () => router.push("/entities"),
    },
    ...(onTriggerSync
      ? [
          {
            id: "sync-hot",
            label: "Sync Hot Sources Now",
            hint: "Trigger instant live fetch of hot feeds",
            icon: RefreshCw,
            run: () => onTriggerSync("hot"),
          },
          {
            id: "sync-all",
            label: "Sync ALL Sources Now",
            hint: "Full refresh across hot, normal, and slow tiers",
            icon: RefreshCw,
            run: () => onTriggerSync("all"),
          },
        ]
      : []),
    ...(onOpenSubmit
      ? [
          {
            id: "submit",
            label: "Submit a Link (X / LinkedIn / Web)",
            hint: "Queue a manual link for instant publishing",
            icon: PlusCircle,
            run: () => onOpenSubmit(),
          },
        ]
      : []),
  ].filter((a) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q);
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700 bg-surface-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 text-cyan-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page or run action..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {actions.length === 0 ? (
            <p className="p-4 text-center text-xs text-slate-500">No matching commands.</p>
          ) : (
            actions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    action.run();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-slate-800/80"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-800 text-cyan-300">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white">{action.label}</div>
                    <div className="text-[11px] text-slate-400">{action.hint}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div className="flex items-center justify-between border-t border-slate-800 bg-surface-950/60 px-4 py-2 text-[11px] text-slate-500">
          <span>Quick Command Palette</span>
          <span className="font-mono">Esc to close</span>
        </div>
      </div>
    </div>
  );
}
