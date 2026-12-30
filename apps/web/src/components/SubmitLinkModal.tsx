"use client";

import { useState, type FormEvent } from "react";
import { Send, X } from "lucide-react";
import { API_BASE_URL } from "@/lib/format";

interface SubmitLinkModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function SubmitLinkModal({ open, onClose, onSubmitted }: SubmitLinkModalProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [sectionHint, setSectionHint] = useState<"ai" | "startups">("ai");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url.trim(),
          title: title.trim() || undefined,
          note: note.trim() || undefined,
          sectionHint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", message: data.error || "Could not submit link" });
      } else {
        setFeedback({
          type: "ok",
          message:
            data.message ||
            "Link queued! The worker will enrich and publish it in the next cycle.",
        });
        setUrl("");
        setTitle("");
        setNote("");
        onSubmitted?.();
      }
    } catch {
      setFeedback({ type: "err", message: "API unreachable. Make sure the backend is running." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-surface-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">Submit a Link</h2>
            <p className="text-xs text-slate-400">
              Curate X, LinkedIn, Instagram, or web updates legally without scraping.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">URL *</label>
            <input
              type="url"
              required
              placeholder="https://x.com/... or https://startup.in/launch"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Section</label>
              <select
                value={sectionHint}
                onChange={(e) => setSectionHint(e.target.value as "ai" | "startups")}
                className="w-full rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="ai">AI</option>
                <option value="startups">Startups</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Title (optional)</label>
              <input
                type="text"
                placeholder="Headline or model/startup name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Context / Note (optional)</label>
            <textarea
              rows={3}
              placeholder="Key takeaway, official repo link, or funding details..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-3 py-2 text-xs ${
                feedback.type === "ok"
                  ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30"
                  : "bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30"
              }`}
            >
              {feedback.message}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {submitting ? "Queueing..." : "Submit Link"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
