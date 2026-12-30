"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  IndianRupee,
  Lock,
  Mail,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { CountryFlag } from "@/components/CountryFlag";
import { Navbar } from "@/components/Navbar";
import { API_BASE_URL, formatRelativeTime } from "@/lib/format";
import type {
  JobsResponse,
  LiveStartupJob,
  TailorApplicationResponse,
} from "@/lib/types";

type AppStatus = "new" | "saved" | "applied" | "interview" | "offer";

interface PrivateCandidateProfile {
  name: string;
  email: string;
  phone: string;
  college: string;
  branch: string;
  cgpa: string;
  githubUrl: string;
  linkedinUrl: string;
  portfolioUrl: string;
  skillsText: string;
  experienceSummary: string;
  projectsSummary: string;
  resumeFileName: string;
  resumeDataUrl: string;
}

const DEFAULT_PRIVATE_PROFILE: PrivateCandidateProfile = {
  name: "",
  email: "",
  phone: "",
  college: "New Horizon College of Engineering, Bengaluru",
  branch: "8th Sem B.E. Artificial Intelligence & Machine Learning (2023–2027)",
  cgpa: "7.64",
  githubUrl: "",
  linkedinUrl: "",
  portfolioUrl: "https://pulseai-hub.vercel.app",
  skillsText:
    "Python, JavaScript, TypeScript, Java, C, SQL, React.js, Next.js, HTML5, CSS3, Tailwind CSS, UI/UX, React Native, Node.js, Express.js, REST APIs, MongoDB, Gemini API, LLM APIs, E2E Testing, QA, Manual & Regression Testing, Git, Docker, Vercel, Figma, Framer, Healthcare AI",
  experienceSummary:
    "3-month Software Testing (QA) Intern at GoLookAround (E2E & regression testing on 3 live products: NxtSft, Horsey, GLA across browsers, desktop & mobile) + Freelance Web Developer (buildtecture.in, onenessyoga.in).",
  projectsSummary:
    "PulseAI Hub — AI & Startup Intelligence Platform (live Next.js 15, TypeScript, Express, Gemini API, Vercel app pulling 80 sources, AI tools directory, Bengaluru startup jobs copilot, watchlists & RSS 2.0 feed) + Silver Spectrum TechFest 2025 Hackathon Website.",
  resumeFileName: "",
  resumeDataUrl: "",
};

const PROFILE_STORAGE_KEY = "pulseai_private_candidate_profile_v1";
const TRACKER_STORAGE_KEY = "pulseai_private_job_tracker_v1";

const ROLE_TRACKS = [
  { id: "", label: "All Tech Roles" },
  { id: "ai-ml", label: "AI & ML" },
  { id: "frontend", label: "Frontend / UI-UX" },
  { id: "fullstack", label: "Full-Stack / SDE" },
  { id: "qa-testing", label: "QA & Testing" },
  { id: "mobile", label: "Mobile / React Native" },
] as const;

const DOMAIN_TABS = [
  { id: "", label: "All Startups" },
  { id: "healthcare-ai", label: "Healthcare AI" },
  { id: "ai", label: "AI Labs & Agents" },
  { id: "devtools", label: "DevTools" },
  { id: "fintech", label: "FinTech" },
  { id: "saas", label: "AI SaaS" },
  { id: "consumer", label: "Consumer" },
] as const;

const STATUS_BADGE: Record<AppStatus, string> = {
  new: "bg-slate-800 text-slate-300",
  saved: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40",
  applied: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40",
  interview: "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/40",
  offer: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/40",
};

function matchBadgeStyle(score: number): string {
  if (score >= 80) return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/45";
  if (score >= 65) return "bg-cyan-500/15 text-cyan-300 ring-cyan-500/40";
  return "bg-amber-500/15 text-amber-300 ring-amber-500/35";
}

export default function BengaluruJobsPage() {
  const [data, setData] = useState<JobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [fresherOnly, setFresherOnly] = useState(true);
  const [roleTrack, setRoleTrack] = useState("");
  const [domain, setDomain] = useState("");
  const [trackerFilter, setTrackerFilter] = useState<"" | AppStatus>("");

  // Private browser-only resume & tracker state (never exposed publicly)
  const [profile, setProfile] = useState<PrivateCandidateProfile>(DEFAULT_PRIVATE_PROFILE);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [tracker, setTracker] = useState<Record<string, { status: AppStatus; updatedAt: string }>>({});

  // AI Apply Copilot modal state
  const [activeJob, setActiveJob] = useState<LiveStartupJob | null>(null);
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailored, setTailored] = useState<TailorApplicationResponse | null>(null);
  const [coverLetterDraft, setCoverLetterDraft] = useState("");
  const [emailBodyDraft, setEmailBodyDraft] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (savedProfile) {
        setProfile({ ...DEFAULT_PRIVATE_PROFILE, ...JSON.parse(savedProfile) });
      }
      const savedTracker = localStorage.getItem(TRACKER_STORAGE_KEY);
      if (savedTracker) {
        setTracker(JSON.parse(savedTracker));
      }
    } catch {
      // ignore localStorage errors
    }
  }, []);

  const loadJobs = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("minStipendK", "10");
        params.set("minCtcLpa", "5");
        if (fresherOnly && !employmentType) params.set("fresherOnly", "true");
        if (employmentType) params.set("employmentType", employmentType);
        if (roleTrack) params.set("roleTrack", roleTrack);
        if (domain) params.set("domain", domain);
        if (search.trim()) params.set("search", search.trim());
        if (profile.skillsText.trim()) params.set("skills", profile.skillsText.trim());
        if (forceRefresh) params.set("refresh", "1");

        const res = await fetch(`${API_BASE_URL}/api/jobs?${params.toString()}`);
        if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
        setData(await res.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch Bengaluru startup boards");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fresherOnly, employmentType, roleTrack, domain, search, profile.skillsText]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadJobs(false);
    }, 150);
    return () => clearTimeout(t);
  }, [loadJobs]);

  function savePrivateProfile(next: PrivateCandidateProfile) {
    setProfile(next);
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
      setProfileSavedToast(true);
      setTimeout(() => setProfileSavedToast(false), 2500);
    } catch {
      // ignore quota error
    }
  }

  function handleResumeUpload(file: File | null) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      alert("Please choose a resume PDF under 3 MB so it fits safely in local browser storage.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      savePrivateProfile({
        ...profile,
        resumeFileName: file.name,
        resumeDataUrl: dataUrl,
      });
    };
    reader.readAsDataURL(file);
  }

  function updateJobStatus(jobId: string, status: AppStatus) {
    setTracker((prev) => {
      const next = { ...prev, [jobId]: { status, updatedAt: new Date().toISOString() } };
      try {
        localStorage.setItem(TRACKER_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function openApplyCopilot(job: LiveStartupJob) {
    setActiveJob(job);
    setTailored(null);
    setCoverLetterDraft("");
    setEmailBodyDraft("");
    setTailorLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/jobs/tailor`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job: {
            companyName: job.companyName,
            companySummary: job.companySummary,
            title: job.title,
            location: job.location,
            packageLabel: job.packageLabel,
            employmentType: job.employmentType,
            snippet: job.snippet,
          },
          candidate: {
            name: profile.name || undefined,
            college: profile.college,
            branch: profile.branch,
            cgpa: profile.cgpa,
            skills: profile.skillsText
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            experienceSummary: profile.experienceSummary,
            projectsSummary: profile.projectsSummary,
            githubUrl: profile.githubUrl || undefined,
            linkedinUrl: profile.linkedinUrl || undefined,
            portfolioUrl: profile.portfolioUrl || undefined,
          },
        }),
      });
      if (res.ok) {
        const result = (await res.json()) as TailorApplicationResponse;
        setTailored(result);
        setCoverLetterDraft(result.coverLetter);
        setEmailBodyDraft(result.coldEmailBody);
      }
    } finally {
      setTailorLoading(false);
    }
  }

  function copyText(key: string, value: string) {
    if (!value) return;
    navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  const visibleJobs = useMemo(() => {
    const list = data?.jobs ?? [];
    if (!trackerFilter) return list;
    return list.filter((j) => (tracker[j.id]?.status ?? "new") === trackerFilter);
  }, [data?.jobs, tracker, trackerFilter]);

  const appliedCount = useMemo(
    () => Object.values(tracker).filter((t) => ["applied", "interview", "offer"].includes(t.status)).length,
    [tracker]
  );

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Hero */}
        <section className="mb-6 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-surface-900 via-surface-900 to-emerald-950/25 p-6 shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35">
                  <CountryFlag code="IN" className="h-3 w-4" />
                  Bengaluru Startups • Live ATS Feeds
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/35">
                  <IndianRupee className="h-3 w-3" />
                  Internships &gt; ₹10k/mo • Full-Time ≥ 5 LPA
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Bengaluru Startup Jobs &amp; AI Apply Copilot
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Real-time openings pulled straight from official Bengaluru startup ATS boards (Greenhouse, Lever &amp; Ashby) — scored against your B.Tech AI/ML + React + QA resume with company summaries, package bands, AI-tailored cover letters, and 1-click ATS apply tools.
              </p>
            </div>

            {data && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-emerald-300">{data.counts.totalLiveJobs}</div>
                  <div className="text-[11px] text-slate-400">Live BLR/IN Roles</div>
                </div>
                <div className="rounded-xl border border-cyan-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-cyan-300">
                    {data.counts.internships + data.counts.fresherRoles}
                  </div>
                  <div className="text-[11px] text-slate-400">Intern &amp; Entry</div>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-amber-300">{data.counts.highMatch}</div>
                  <div className="text-[11px] text-slate-400">65%+ Match</div>
                </div>
                <div className="rounded-xl border border-violet-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-violet-300">{appliedCount}</div>
                  <div className="text-[11px] text-slate-400">Applied (Private)</div>
                </div>
              </div>
            )}
          </div>

          {/* Action Bar: Search + Private Resume Vault + Refresh */}
          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1 md:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Dozee, Sarvam, Bolna, CloudSEK, React, QA, AI..."
                className="w-full rounded-xl border border-slate-700 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/25"
              >
                <Lock className="h-3.5 w-3.5" />
                {profile.resumeFileName ? `Resume Vault (${profile.resumeFileName.slice(0, 18)})` : "My Private Resume Vault"}
              </button>

              <button
                type="button"
                onClick={() => loadJobs(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-950 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Fetching 28 ATS Boards..." : "Refresh Live Boards"}
              </button>
            </div>
          </div>

          {/* Private Browser-Only Resume Vault Drawer */}
          {profileOpen && (
            <div className="mt-5 rounded-2xl border border-cyan-500/30 bg-surface-950/90 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                    <UserCheck className="h-4 w-4 text-cyan-400" />
                    Private Resume &amp; Auto-Fill Vault (Local to Your Browser Only)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Your contact info and uploaded resume PDF stay 100% private in your browser&apos;s localStorage — never published or shared on the public site.
                  </p>
                </div>
                {profileSavedToast && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Saved locally
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <input
                  type="text"
                  placeholder="Full Name (private)"
                  value={profile.name}
                  onChange={(e) => savePrivateProfile({ ...profile, name: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="email"
                  placeholder="Email (private)"
                  value={profile.email}
                  onChange={(e) => savePrivateProfile({ ...profile, email: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="tel"
                  placeholder="Phone (private)"
                  value={profile.phone}
                  onChange={(e) => savePrivateProfile({ ...profile, phone: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="GitHub URL"
                  value={profile.githubUrl}
                  onChange={(e) => savePrivateProfile({ ...profile, githubUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="LinkedIn URL"
                  value={profile.linkedinUrl}
                  onChange={(e) => savePrivateProfile({ ...profile, linkedinUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="Portfolio / Live App URL"
                  value={profile.portfolioUrl}
                  onChange={(e) => savePrivateProfile({ ...profile, portfolioUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="College / University"
                  value={profile.college}
                  onChange={(e) => savePrivateProfile({ ...profile, college: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Degree / Branch / Semester"
                  value={profile.branch}
                  onChange={(e) => savePrivateProfile({ ...profile, branch: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="CGPA (e.g. 7.64)"
                  value={profile.cgpa}
                  onChange={(e) => savePrivateProfile({ ...profile, cgpa: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Skills (used for live job matching)
                  </label>
                  <textarea
                    rows={3}
                    value={profile.skillsText}
                    onChange={(e) => savePrivateProfile({ ...profile, skillsText: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Experience (used by AI Cover Letter Copilot)
                  </label>
                  <textarea
                    rows={3}
                    value={profile.experienceSummary}
                    onChange={(e) => savePrivateProfile({ ...profile, experienceSummary: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Key Projects (used by AI Cover Letter Copilot)
                  </label>
                  <textarea
                    rows={3}
                    value={profile.projectsSummary}
                    onChange={(e) => savePrivateProfile({ ...profile, projectsSummary: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-700 bg-surface-900/60 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <FileText className="h-4 w-4 text-emerald-400" />
                  {profile.resumeFileName ? (
                    <span>
                      Stored Resume PDF: <strong className="text-emerald-300">{profile.resumeFileName}</strong>
                    </span>
                  ) : (
                    <span>Attach your latest Resume PDF (stored locally in your browser for quick upload)</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {profile.resumeDataUrl && (
                    <a
                      href={profile.resumeDataUrl}
                      download={profile.resumeFileName || "resume.pdf"}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      Download Copy
                    </a>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400">
                    <Upload className="h-3.5 w-3.5" />
                    Upload PDF
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={(e) => handleResumeUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Filter Controls */}
        <section className="mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("");
                  setFresherOnly(true);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  fresherOnly && !employmentType
                    ? "bg-emerald-400 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                Internships &amp; Fresher (8th Sem)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("internship");
                  setFresherOnly(false);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  employmentType === "internship"
                    ? "bg-cyan-400 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                Internships Only (&gt;₹10k)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("fresher-fulltime");
                  setFresherOnly(false);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  employmentType === "fresher-fulltime"
                    ? "bg-amber-400 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                Fresher / Early Full-Time (≥5 LPA)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("");
                  setFresherOnly(false);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  !fresherOnly && !employmentType
                    ? "bg-slate-200 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                All Bengaluru Roles
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Tracker:</span>
              {(["", "saved", "applied", "interview"] as const).map((st) => (
                <button
                  key={st || "all"}
                  type="button"
                  onClick={() => setTrackerFilter(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition ${
                    trackerFilter === st
                      ? "bg-violet-500/25 text-violet-200 ring-1 ring-violet-500/45"
                      : "border border-slate-800 bg-surface-900 text-slate-400 hover:text-white"
                  }`}
                >
                  {st || "All"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ROLE_TRACKS.map((r) => (
              <button
                key={r.id || "all-roles"}
                type="button"
                onClick={() => setRoleTrack(r.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  roleTrack === r.id
                    ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/45"
                    : "border border-slate-800 bg-surface-900/70 text-slate-400 hover:text-white"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DOMAIN_TABS.map((d) => (
              <button
                key={d.id || "all-domains"}
                type="button"
                onClick={() => setDomain(d.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  domain === d.id
                    ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40"
                    : "border border-slate-800/80 bg-surface-950/60 text-slate-400 hover:text-white"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </section>

        {/* Live Startup Openings Grid */}
        <section className="mb-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Briefcase className="h-5 w-5 text-emerald-400" />
              Live Bengaluru Startup Openings ({visibleJobs.length})
            </h2>
            {data && (
              <span className="text-xs text-slate-400">
                Live from {data.counts.boardsWithOpenings}/{data.counts.boardsChecked} official startup ATS boards • Synced{" "}
                {formatRelativeTime(data.fetchedAt)}
              </span>
            )}
          </div>

          {error && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              <span>Unable to fetch live Bengaluru startup boards: {error}</span>
              <button
                type="button"
                onClick={() => void loadJobs(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-3 py-1 font-semibold text-rose-100 hover:bg-rose-500/35"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="h-72 animate-pulse rounded-2xl border border-slate-800 bg-surface-900" />
              ))}
            </div>
          ) : visibleJobs.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-surface-900/70 p-8 text-center">
              <p className="text-sm text-slate-300">No openings match this exact filter combination right now.</p>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("");
                  setFresherOnly(false);
                  setRoleTrack("");
                  setDomain("");
                  setTrackerFilter("");
                  setSearch("");
                }}
                className="mt-3 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300"
              >
                Reset Filters &amp; Show All Live Roles
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {visibleJobs.map((job) => {
                const status = tracker[job.id]?.status ?? "new";
                return (
                  <article
                    key={job.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-surface-900/85 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-emerald-500/45 hover:shadow-xl hover:shadow-emerald-950/20"
                  >
                    <div>
                      {/* Top badges */}
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${matchBadgeStyle(job.matchScore)}`}
                        >
                          {job.matchScore}% Match
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-200">
                            {job.employmentType === "internship"
                              ? "Internship"
                              : job.employmentType === "fresher-fulltime"
                                ? "Entry / Early"
                                : "Experienced"}
                          </span>
                          <span className="rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium uppercase text-cyan-300">
                            {job.ats}
                          </span>
                        </div>
                      </div>

                      {/* Title & Company */}
                      <h3 className="text-base font-bold leading-snug text-white">
                        <a href={job.applyUrl} target="_blank" rel="noopener noreferrer" className="hover:text-emerald-300 hover:underline">
                          {job.title}
                        </a>
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                        <a
                          href={job.companyWebsite}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:underline"
                        >
                          <Building2 className="h-3.5 w-3.5" />
                          {job.companyName}
                        </a>
                        <span className="text-slate-600">•</span>
                        <span className="text-slate-400">{job.companyStage}</span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-1 text-xs text-slate-400">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span className="truncate">{job.location}</span>
                      </div>

                      {/* Company Summary */}
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{job.companySummary}</p>

                      {/* Package / Stipend Box */}
                      <div className="mt-3 rounded-xl border border-emerald-500/20 bg-surface-950/85 px-3 py-2">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                          <span className="inline-flex items-center gap-1">
                            <IndianRupee className="h-3 w-3" />
                            {job.employmentType === "internship" ? "Stipend (>₹10k)" : "Package (≥5 LPA)"}
                          </span>
                          <span className="font-normal text-slate-400">
                            {job.compensationSource === "listed" ? "Listed" : "Startup Band"}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-white">{job.packageLabel}</p>
                      </div>

                      {/* Why you fit + matched skills */}
                      <p className="mt-2.5 text-[11px] text-cyan-200/90">{job.whyYouFit}</p>
                      {job.matchedSkills.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {job.matchedSkills.slice(0, 5).map((sk) => (
                            <span
                              key={sk}
                              className="rounded-md border border-slate-700/80 bg-surface-950 px-2 py-0.5 text-[10px] font-medium text-slate-300"
                            >
                              {sk}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="mt-4 space-y-2 border-t border-slate-800/80 pt-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openApplyCopilot(job)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          AI Tailor &amp; Apply
                        </button>
                        <a
                          href={job.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:text-white"
                          title="Open official application page directly"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Apply
                        </a>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize ${STATUS_BADGE[status]}`}>
                          Status: {status}
                        </span>
                        <select
                          aria-label="Update application status"
                          value={status}
                          onChange={(e) => updateJobStatus(job.id, e.target.value as AppStatus)}
                          className="rounded-lg border border-slate-800 bg-surface-950 px-2 py-1 text-[11px] text-slate-300 focus:border-emerald-500 focus:outline-none"
                        >
                          <option value="new">Mark New</option>
                          <option value="saved">Save for Later</option>
                          <option value="applied">Applied ✓</option>
                          <option value="interview">Interview</option>
                          <option value="offer">Offer 🎉</option>
                        </select>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Pre-Filtered Bengaluru Startup Portals */}
        {data && data.discoveryPortals.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-white">
              <Sparkles className="h-5 w-5 text-amber-400" />
              Pre-Filtered Bengaluru Startup Portals (Seed &amp; Early Stage)
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.discoveryPortals.map((portal) => (
                <a
                  key={portal.id}
                  href={portal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group rounded-2xl border border-slate-800 bg-surface-900/75 p-4 transition hover:border-amber-500/45 hover:bg-surface-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-white group-hover:text-amber-300">{portal.name}</h3>
                    <ExternalLink className="h-4 w-4 shrink-0 text-slate-500 group-hover:text-amber-300" />
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{portal.description}</p>
                  <p className="mt-2.5 font-mono text-[11px] text-emerald-300">{portal.bestFor}</p>
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Section 3: All 28 Monitored Bengaluru Startup Career Boards */}
        {data && data.startups.length > 0 && (
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-white">
              <Building2 className="h-4 w-4 text-cyan-400" />
              All {data.startups.length} Monitored Bengaluru Startup Career Boards
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.startups.map((st) => (
                <a
                  key={st.id}
                  href={st.careersUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl border border-slate-800/80 bg-surface-900/60 p-3.5 transition hover:border-cyan-500/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{st.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                      {st.domain}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{st.summary}</p>
                  <div className="mt-2 font-mono text-[10px] text-emerald-300">
                    Intern: {st.typicalInternshipStipend} • FTE: {st.typicalFresherCtcLpa}
                  </div>
                </a>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* AI Tailor & Assisted Apply Copilot Modal */}
      {activeJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setActiveJob(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-500/35 bg-surface-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  AI Apply Copilot • {activeJob.companyName}
                </span>
                <h2 className="mt-1.5 text-lg font-bold text-white">{activeJob.title}</h2>
                <p className="text-xs text-slate-400">
                  {activeJob.location} • {activeJob.packageLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveJob(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 1-Click Copy Auto-Fill Strip */}
            <div className="mt-4 rounded-xl border border-slate-800 bg-surface-950/80 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>1-Click Copy for ATS Form Fields</span>
                {!profile.name && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveJob(null);
                      setProfileOpen(true);
                    }}
                    className="text-cyan-400 hover:underline"
                  >
                    Fill Private Vault →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "name", label: "Name", val: profile.name },
                  { key: "email", label: "Email", val: profile.email },
                  { key: "phone", label: "Phone", val: profile.phone },
                  { key: "github", label: "GitHub", val: profile.githubUrl },
                  { key: "linkedin", label: "LinkedIn", val: profile.linkedinUrl },
                  { key: "portfolio", label: "Portfolio", val: profile.portfolioUrl },
                ]
                  .filter((f) => f.val)
                  .map((field) => (
                    <button
                      key={field.key}
                      type="button"
                      onClick={() => copyText(field.key, field.val)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-surface-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-emerald-500/50"
                    >
                      {copiedKey === field.key ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3 text-slate-400" />
                      )}
                      {field.label}
                    </button>
                  ))}
                {profile.resumeDataUrl && (
                  <a
                    href={profile.resumeDataUrl}
                    download={profile.resumeFileName || "resume.pdf"}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
                  >
                    <FileText className="h-3 w-3" />
                    Resume PDF Ready
                  </a>
                )}
              </div>
            </div>

            {tailorLoading ? (
              <div className="my-8 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <RefreshCw className="h-6 w-6 animate-spin text-emerald-400" />
                <span>Analyzing {activeJob.companyName}&apos;s role &amp; tailoring your application with Gemini...</span>
              </div>
            ) : tailored ? (
              <div className="mt-4 space-y-4">
                {/* Company Brief */}
                <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3 text-xs text-amber-100">
                  <strong className="text-amber-300">Company &amp; Role Brief:</strong> {tailored.companyBrief}
                </div>

                {/* Cover Letter */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-bold text-white">
                      Tailored Cover Letter / &ldquo;Why {activeJob.companyName}?&rdquo;
                    </label>
                    <button
                      type="button"
                      onClick={() => copyText("cover", coverLetterDraft)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-slate-700"
                    >
                      {copiedKey === "cover" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedKey === "cover" ? "Copied!" : "Copy Cover Letter"}
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={coverLetterDraft}
                    onChange={(e) => setCoverLetterDraft(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-surface-950 p-3 text-xs leading-relaxed text-slate-200 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Recruiter Cold Email */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-bold text-white">Recruiter / Founder Cold Email</label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          copyText("email", `Subject: ${tailored.coldEmailSubject}\n\n${emailBodyDraft}`)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        {copiedKey === "email" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        Copy Email
                      </button>
                      <a
                        href={`mailto:?subject=${encodeURIComponent(tailored.coldEmailSubject)}&body=${encodeURIComponent(emailBodyDraft)}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 ring-1 ring-cyan-500/40 hover:bg-cyan-500/30"
                      >
                        <Mail className="h-3 w-3" />
                        Open in Mail App
                      </a>
                    </div>
                  </div>
                  <div className="mb-1.5 rounded-lg border border-slate-800 bg-surface-950 px-3 py-1.5 text-[11px] text-slate-300">
                    <span className="text-slate-500">Subject:</span> {tailored.coldEmailSubject}
                  </div>
                  <textarea
                    rows={5}
                    value={emailBodyDraft}
                    onChange={(e) => setEmailBodyDraft(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-surface-950 p-3 text-xs leading-relaxed text-slate-200 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Resume Tips */}
                <div className="rounded-xl border border-slate-800 bg-surface-950/70 p-3">
                  <div className="mb-1.5 text-xs font-bold text-cyan-300">Resume Tips for This Role</div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {tailored.resumeTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>

                {/* Final Action CTA */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      updateJobStatus(activeJob.id, "saved");
                      setActiveJob(null);
                    }}
                    className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                  >
                    Save for Later
                  </button>
                  <a
                    href={activeJob.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => updateJobStatus(activeJob.id, "applied")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Official Apply Form &amp; Mark Applied
                  </a>
                </div>
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-rose-400">
                Could not generate tailored note right now — you can still apply directly below.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
