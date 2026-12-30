import Link from "next/link";
import { Activity, Cpu, Github, Rss } from "lucide-react";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-800/80 bg-surface-950/85">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 text-xs text-slate-400 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-indigo-600 text-white">
            <Cpu className="h-4 w-4" />
          </span>
          <div>
            <p className="font-semibold text-slate-200">
              PulseAI Hub <span className="font-normal text-slate-500">• India-First AI &amp; Startups Intelligence</span>
            </p>
            <p className="text-[11px] text-slate-500">
              Hourly automated ingestion • 80 curated sources • 28 live Bengaluru startup ATS boards
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/" className="hover:text-cyan-300">
            Live Feed
          </Link>
          <Link href="/directory" className="hover:text-cyan-300">
            AI Tools
          </Link>
          <Link href="/bengaluru" className="hover:text-amber-300">
            Bengaluru Hub
          </Link>
          <Link href="/jobs" className="hover:text-emerald-300">
            BLR Jobs
          </Link>
          <Link href="/sources" className="hover:text-cyan-300">
            Sources
          </Link>
          <Link href="/entities" className="hover:text-cyan-300">
            Entities
          </Link>
          <span className="text-slate-700">|</span>
          <a
            href="/api/feed.rss"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-orange-300"
          >
            <Rss className="h-3.5 w-3.5" />
            RSS 2.0
          </a>
          <a
            href="/api/feed.json"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-cyan-300"
          >
            JSON Feed
          </a>
          <a
            href="/health"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-emerald-300"
          >
            <Activity className="h-3.5 w-3.5" />
            Status
          </a>
          <a
            href="https://github.com/yashaswi1423/PULSE-AI"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-white"
          >
            <Github className="h-3.5 w-3.5" />
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
