"use client";

import Link from "next/link";
import { AlertTriangle, Radio, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/40">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <h1 className="text-2xl font-bold text-white">Something went wrong</h1>
      <p className="mt-2 max-w-md text-xs text-slate-400">
        {error?.message || "An unexpected client error occurred while rendering PulseAI Hub."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={reset}
          className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-cyan-300"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try Again
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-900 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
        >
          <Radio className="h-3.5 w-3.5" />
          Back to Live Feed
        </Link>
      </div>
    </div>
  );
}
