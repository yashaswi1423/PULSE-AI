import Link from "next/link";
import { Briefcase, Compass, Cpu, MapPin, Radio } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white shadow-lg shadow-cyan-500/20">
        <Cpu className="h-7 w-7" />
      </div>
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-cyan-400">Error 404</p>
      <h1 className="mt-2 text-3xl font-bold text-white">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        This route doesn&apos;t exist on PulseAI Hub. Jump straight back into the live AI &amp; Bengaluru startup intelligence feeds below.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-300"
        >
          <Radio className="h-3.5 w-3.5" />
          Live Feed
        </Link>
        <Link
          href="/directory"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/40 hover:text-white"
        >
          <Compass className="h-3.5 w-3.5" />
          AI Tools
        </Link>
        <Link
          href="/bengaluru"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-amber-500/40 hover:text-white"
        >
          <MapPin className="h-3.5 w-3.5" />
          Bengaluru Hub
        </Link>
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-white"
        >
          <Briefcase className="h-3.5 w-3.5" />
          BLR Jobs
        </Link>
      </div>
    </div>
  );
}
