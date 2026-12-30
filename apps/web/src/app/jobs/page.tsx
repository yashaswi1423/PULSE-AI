"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  GraduationCap,
  IndianRupee,
  Lock,
  Mail,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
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
  LiveStartupJobDetail,
  ParsedResumeResponse,
  RoleCategory,
  RoleTrack,
  TailorApplicationResponse,
} from "@/lib/types";

type AppStatus = "new" | "saved" | "applied" | "interview" | "offer";

interface ResumeProfileSlot {
  id: string;
  label: string;
  preferredCategory: "all" | RoleCategory;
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

interface PrivateVaultState {
  activeProfileId: string;
  profiles: ResumeProfileSlot[];
}

function createEmptySlot(
  id: string,
  label: string,
  preferredCategory: "all" | RoleCategory
): ResumeProfileSlot {
  return {
    id,
    label,
    preferredCategory,
    name: "",
    email: "",
    phone: "",
    college: "",
    branch: "",
    cgpa: "",
    githubUrl: "",
    linkedinUrl: "",
    portfolioUrl: "",
    skillsText: "",
    experienceSummary: "",
    projectsSummary: "",
    resumeFileName: "",
    resumeDataUrl: "",
  };
}

const DEFAULT_VAULT: PrivateVaultState = {
  activeProfileId: "tech-default",
  profiles: [
    createEmptySlot("tech-default", "Tech / Engineering Resume", "tech"),
    createEmptySlot("nontech-default", "Non-Tech / Marketing & Ops Resume", "non-tech"),
  ],
};

const VAULT_STORAGE_KEY = "pulseai_vtu_resume_vault_v2";
const TRACKER_STORAGE_KEY = "pulseai_private_job_tracker_v1";

interface VtuBranchPreset {
  id: string;
  label: string;
  category: RoleCategory;
  track: RoleTrack | "";
  skills: string;
}

const VTU_PRESETS: VtuBranchPreset[] = [
  {
    id: "cse-aiml",
    label: "CSE / ISE / AI-ML",
    category: "tech",
    track: "ai-ml",
    skills: "Python, AI/ML, JavaScript, TypeScript, React, Next.js, Node.js, SQL, Git, LLM APIs",
  },
  {
    id: "fullstack",
    label: "Full-Stack / Frontend",
    category: "tech",
    track: "fullstack",
    skills: "JavaScript, TypeScript, React.js, Next.js, Node.js, Express.js, MongoDB, REST APIs, Tailwind CSS",
  },
  {
    id: "qa-sdet",
    label: "QA / Testing",
    category: "tech",
    track: "qa-testing",
    skills: "QA, Manual Testing, E2E Testing, Regression Testing, Playwright, Selenium, API Testing, Bug Reporting",
  },
  {
    id: "data",
    label: "Data & Analytics",
    category: "tech",
    track: "data-analytics",
    skills: "Python, SQL, Pandas, Power BI, Tableau, Excel, Data Analytics, Machine Learning",
  },
  {
    id: "ece-core",
    label: "ECE / EEE / Core",
    category: "tech",
    track: "core-hardware",
    skills: "Embedded C, Firmware, IoT, VLSI, Verilog, PCB, MATLAB, Robotics, Hardware",
  },
  {
    id: "social-content",
    label: "Social Media & Content",
    category: "non-tech",
    track: "marketing-social",
    skills: "Social Media Management, Instagram Reels, Content Creation, Content Writing, Video Shooting, Video Editing, Digital Marketing, Campaigns",
  },
  {
    id: "sales-outreach",
    label: "Sales & Client Outreach",
    category: "non-tech",
    track: "sales-bd",
    skills: "Lead Generation, Sales, Cold Calling, Cold Emailing, Client Communication, B2B Outreach, Partnerships, Account Management",
  },
  {
    id: "ops-pm",
    label: "Operations & Coordination",
    category: "non-tech",
    track: "operations-pm",
    skills: "Project Coordination, Client Communication, Team Management, Operations, Onboarding, Customer Success, Product Management",
  },
  {
    id: "design-creative",
    label: "UI/UX & Design",
    category: "non-tech",
    track: "design-creative",
    skills: "Figma, Framer, UI/UX Design, Brand Design, Visual Design, Canva, Prototyping, Video Editing",
  },
  {
    id: "hr-finance",
    label: "HR, People & Finance",
    category: "non-tech",
    track: "hr-finance-legal",
    skills: "HR, People Operations, Talent Acquisition, Recruitment, Finance, Accounting, Excel",
  },
];

const TECH_TRACKS: Array<{ id: RoleTrack | ""; label: string }> = [
  { id: "", label: "All Tech" },
  { id: "ai-ml", label: "AI & ML" },
  { id: "fullstack", label: "Full-Stack / SDE" },
  { id: "frontend", label: "Frontend / Web" },
  { id: "qa-testing", label: "QA & Testing" },
  { id: "mobile", label: "Mobile / React Native" },
  { id: "data-analytics", label: "Data & Analytics" },
  { id: "core-hardware", label: "Core / ECE / Hardware" },
];

const NON_TECH_TRACKS: Array<{ id: RoleTrack | ""; label: string }> = [
  { id: "", label: "All Non-Tech" },
  { id: "marketing-social", label: "Social Media, Content & Marketing" },
  { id: "sales-bd", label: "Sales, BD & Outreach" },
  { id: "operations-pm", label: "Operations, Coordination & PM" },
  { id: "design-creative", label: "Design, Figma & Creative" },
  { id: "hr-finance-legal", label: "HR, Finance & Legal" },
];

const TRACK_LABELS: Record<RoleTrack, string> = {
  "ai-ml": "AI & ML",
  fullstack: "Full-Stack / SDE",
  frontend: "Frontend",
  "qa-testing": "QA & Testing",
  mobile: "Mobile",
  "data-analytics": "Data & Analytics",
  "core-hardware": "Core / Hardware",
  "marketing-social": "Social & Marketing",
  "sales-bd": "Sales & Outreach",
  "design-creative": "Design & Creative",
  "operations-pm": "Ops & Product",
  "hr-finance-legal": "HR / Finance / Legal",
  other: "General",
};

const STATUS_BADGE: Record<AppStatus, string> = {
  new: "bg-slate-800 text-slate-300",
  saved: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40",
  applied: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40",
  interview: "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/40",
  offer: "bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/40",
};

function matchBadgeStyle(score: number): string {
  if (score >= 78) return "bg-emerald-500/15 text-emerald-300 ring-emerald-500/45";
  if (score >= 60) return "bg-cyan-500/15 text-cyan-300 ring-cyan-500/40";
  return "bg-amber-500/15 text-amber-300 ring-amber-500/35";
}

function formatPostedLabel(postedAt: string | null, freshnessDays: number | null): string {
  if (!postedAt) return "Live on Official ATS";
  if (freshnessDays === 0) return "Posted today";
  if (freshnessDays === 1) return "Posted yesterday";
  if (freshnessDays !== null && freshnessDays <= 30) return `Posted ${freshnessDays}d ago`;
  return `Updated ${formatRelativeTime(postedAt)}`;
}

export default function VtuBengaluruJobsPortalPage() {
  const [data, setData] = useState<JobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shareable URL-synced filters
  const [search, setSearch] = useState("");
  const [roleCategory, setRoleCategory] = useState<"" | RoleCategory>("");
  const [roleTrack, setRoleTrack] = useState<"" | RoleTrack>("");
  const [employmentType, setEmploymentType] = useState("");
  const [fresherOnly, setFresherOnly] = useState(true);
  const [locationScope, setLocationScope] = useState<"all" | "bengaluru" | "remote">("all");
  const [listedPayOnly, setListedPayOnly] = useState(false);
  const [companyFilter, setCompanyFilter] = useState("");
  const [sortBy, setSortBy] = useState<"match" | "newest" | "company">("match");
  const [trackerFilter, setTrackerFilter] = useState<"" | AppStatus>("");
  const [activePresetId, setActivePresetId] = useState<string>("");
  const [presetSkills, setPresetSkills] = useState<string>("");
  const [urlHydrated, setUrlHydrated] = useState(false);

  // Multi-profile Private Resume Vault (100% local to each student's browser)
  const [vault, setVault] = useState<PrivateVaultState>(DEFAULT_VAULT);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultToast, setVaultToast] = useState<string | null>(null);
  const [parsingResume, setParsingResume] = useState(false);
  const [pasteResumeText, setPasteResumeText] = useState("");
  const [tracker, setTracker] = useState<Record<string, { status: AppStatus; updatedAt: string }>>({});

  // Share feedback
  const [shareCopied, setShareCopied] = useState(false);

  // Full JD modal state
  const [jdModalJob, setJdModalJob] = useState<LiveStartupJob | null>(null);
  const [jdDetail, setJdDetail] = useState<LiveStartupJobDetail | null>(null);
  const [jdLoading, setJdLoading] = useState(false);

  // AI Apply Copilot modal state
  const [activeJob, setActiveJob] = useState<LiveStartupJob | null>(null);
  const [tailorLoading, setTailorLoading] = useState(false);
  const [tailored, setTailored] = useState<TailorApplicationResponse | null>(null);
  const [coverLetterDraft, setCoverLetterDraft] = useState("");
  const [emailBodyDraft, setEmailBodyDraft] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activeProfile = useMemo(
    () => vault.profiles.find((p) => p.id === vault.activeProfileId) ?? vault.profiles[0],
    [vault]
  );

  // Hydrate URL params + localStorage once on mount
  useEffect(() => {
    try {
      const savedVault = localStorage.getItem(VAULT_STORAGE_KEY);
      if (savedVault) {
        const parsed = JSON.parse(savedVault) as PrivateVaultState;
        if (parsed?.profiles?.length > 0) setVault(parsed);
      }
      const savedTracker = localStorage.getItem(TRACKER_STORAGE_KEY);
      if (savedTracker) setTracker(JSON.parse(savedTracker));
    } catch {
      // ignore localStorage errors
    }

    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const cat = sp.get("category");
      if (cat === "tech" || cat === "non-tech") setRoleCategory(cat);
      const trk = sp.get("track");
      if (trk) setRoleTrack(trk as RoleTrack);
      const emp = sp.get("type");
      if (emp === "all") {
        setFresherOnly(false);
        setEmploymentType("");
      } else if (emp === "internship" || emp === "fresher-fulltime") {
        setEmploymentType(emp);
        setFresherOnly(false);
      }
      const loc = sp.get("loc");
      if (loc === "bengaluru" || loc === "remote") setLocationScope(loc);
      const q = sp.get("q");
      if (q) setSearch(q);
      const co = sp.get("company");
      if (co) setCompanyFilter(co);
      const srt = sp.get("sort");
      if (srt === "newest" || srt === "company") setSortBy(srt);
    }
    setUrlHydrated(true);
  }, []);

  // Keep shareable URL synced with active filters
  useEffect(() => {
    if (!urlHydrated || typeof window === "undefined") return;
    const sp = new URLSearchParams();
    if (roleCategory) sp.set("category", roleCategory);
    if (roleTrack) sp.set("track", roleTrack);
    if (employmentType) sp.set("type", employmentType);
    else if (!fresherOnly) sp.set("type", "all");
    if (locationScope !== "all") sp.set("loc", locationScope);
    if (search.trim()) sp.set("q", search.trim());
    if (companyFilter) sp.set("company", companyFilter);
    if (sortBy !== "match") sp.set("sort", sortBy);
    const qs = sp.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [urlHydrated, roleCategory, roleTrack, employmentType, fresherOnly, locationScope, search, companyFilter, sortBy]);

  const persistVault = useCallback((next: PrivateVaultState, toastMsg?: string) => {
    setVault(next);
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
      if (toastMsg) {
        setVaultToast(toastMsg);
        setTimeout(() => setVaultToast(null), 3200);
      }
    } catch {
      setVaultToast("Saved in session (browser storage full — try a smaller PDF)");
      setTimeout(() => setVaultToast(null), 3500);
    }
  }, []);

  const updateActiveProfile = useCallback(
    (patch: Partial<ResumeProfileSlot>, toastMsg?: string) => {
      const next: PrivateVaultState = {
        ...vault,
        profiles: vault.profiles.map((p) =>
          p.id === activeProfile.id ? { ...p, ...patch } : p
        ),
      };
      persistVault(next, toastMsg);
    },
    [vault, activeProfile.id, persistVault]
  );

  const effectiveSkills = activeProfile.skillsText.trim() || presetSkills;

  const loadJobs = useCallback(
    async (forceRefresh = false) => {
      if (!urlHydrated) return;
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("minStipendK", "10");
        params.set("minCtcLpa", "5");
        if (fresherOnly && !employmentType) params.set("fresherOnly", "true");
        if (employmentType) params.set("employmentType", employmentType);
        if (roleCategory) params.set("category", roleCategory);
        if (roleTrack) params.set("roleTrack", roleTrack);
        if (locationScope !== "all") params.set("locationScope", locationScope);
        if (listedPayOnly) params.set("listedPayOnly", "true");
        if (companyFilter) params.set("company", companyFilter);
        if (sortBy) params.set("sort", sortBy);
        if (search.trim()) params.set("search", search.trim());
        if (effectiveSkills) params.set("skills", effectiveSkills);
        if (roleCategory) {
          params.set("preferredCategory", roleCategory);
        } else if (activeProfile.skillsText.trim() && activeProfile.preferredCategory !== "all") {
          params.set("preferredCategory", activeProfile.preferredCategory);
        }
        if (forceRefresh) params.set("refresh", "1");

        const res = await fetch(`${API_BASE_URL}/api/jobs?${params.toString()}`);
        if (!res.ok) throw new Error(`API returned HTTP ${res.status}`);
        setData(await res.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load live company ATS boards");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      urlHydrated,
      fresherOnly,
      employmentType,
      roleCategory,
      roleTrack,
      locationScope,
      listedPayOnly,
      companyFilter,
      sortBy,
      search,
      effectiveSkills,
      activeProfile.skillsText,
      activeProfile.preferredCategory,
    ]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void loadJobs(false);
    }, 140);
    return () => clearTimeout(t);
  }, [loadJobs]);

  async function runStatelessResumeParse(payload: { pdfBase64?: string; text?: string }, fileName?: string, dataUrl?: string) {
    setParsingResume(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/jobs/parse-resume`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error("Could not parse PDF text — you can paste your skills manually below.");
      }
      const parsed = (await res.json()) as ParsedResumeResponse;
      const detectedCat: "all" | RoleCategory =
        parsed.detectedCategory === "non-tech"
          ? "non-tech"
          : parsed.detectedCategory === "tech"
            ? "tech"
            : "all";

      updateActiveProfile(
        {
          ...(fileName ? { resumeFileName: fileName } : {}),
          ...(dataUrl !== undefined ? { resumeDataUrl: dataUrl } : {}),
          preferredCategory: detectedCat,
          skillsText: parsed.extractedSkills.join(", ") || activeProfile.skillsText,
          experienceSummary: parsed.experienceSummary || activeProfile.experienceSummary,
          projectsSummary: parsed.projectsSummary || activeProfile.projectsSummary,
        },
        `Detected ${parsed.detectedCategory.toUpperCase()} resume (${parsed.extractedSkills.length} skills) — jobs re-ranked!`
      );

      if (detectedCat === "non-tech" || detectedCat === "tech") {
        setRoleCategory(detectedCat);
        setRoleTrack("");
      }
      setActivePresetId("");
      setPresetSkills("");
    } catch (err) {
      if (fileName) {
        updateActiveProfile(
          { resumeFileName: fileName, resumeDataUrl: dataUrl ?? "" },
          err instanceof Error ? err.message : "Resume stored locally"
        );
      } else {
        setVaultToast(err instanceof Error ? err.message : "Resume parse failed");
        setTimeout(() => setVaultToast(null), 3500);
      }
    } finally {
      setParsingResume(false);
    }
  }

  function handleResumePdfUpload(file: File | null) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      alert("Please choose a resume PDF under 3 MB so it fits safely in local browser storage.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      void runStatelessResumeParse({ pdfBase64: dataUrl }, file.name, dataUrl);
    };
    reader.readAsDataURL(file);
  }

  function applyVtuPreset(preset: VtuBranchPreset) {
    if (activePresetId === preset.id) {
      setActivePresetId("");
      setPresetSkills("");
      setRoleCategory("");
      setRoleTrack("");
      return;
    }
    setActivePresetId(preset.id);
    setPresetSkills(preset.skills);
    setRoleCategory(preset.category);
    setRoleTrack(preset.track);
  }

  function addCustomProfileSlot() {
    const num = vault.profiles.length + 1;
    const id = `custom-${Date.now()}`;
    const slot = createEmptySlot(id, `Resume Profile #${num}`, "all");
    persistVault(
      { activeProfileId: id, profiles: [...vault.profiles, slot] },
      `Created "${slot.label}"`
    );
  }

  function deleteProfileSlot(id: string) {
    if (vault.profiles.length <= 1) return;
    const remaining = vault.profiles.filter((p) => p.id !== id);
    persistVault(
      {
        activeProfileId: vault.activeProfileId === id ? remaining[0].id : vault.activeProfileId,
        profiles: remaining,
      },
      "Removed resume profile"
    );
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

  async function openFullJd(job: LiveStartupJob) {
    setJdModalJob(job);
    setJdDetail(null);
    setJdLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/jobs/${encodeURIComponent(job.id)}`);
      if (res.ok) {
        const json = (await res.json()) as { job: LiveStartupJobDetail };
        setJdDetail(json.job);
      }
    } finally {
      setJdLoading(false);
    }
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
            roleCategory: job.roleCategory,
            snippet: job.snippet,
          },
          candidate: {
            name: activeProfile.name || undefined,
            college: activeProfile.college || undefined,
            branch: activeProfile.branch || undefined,
            cgpa: activeProfile.cgpa || undefined,
            skills: (effectiveSkills || "")
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            experienceSummary: activeProfile.experienceSummary || undefined,
            projectsSummary: activeProfile.projectsSummary || undefined,
            githubUrl: activeProfile.githubUrl || undefined,
            linkedinUrl: activeProfile.linkedinUrl || undefined,
            portfolioUrl: activeProfile.portfolioUrl || undefined,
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

  function copySharePortalLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard?.writeText(window.location.href);
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2200);
  }

  const whatsappShareUrl = useMemo(() => {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : "https://pulseai-hub.vercel.app/jobs";
    const text = `Check out this genuine real-time VTU & Bengaluru Jobs Portal (Tech + Non-Tech — Internships >₹10k & 5+ LPA direct official company ATS links, zero fake jobs): ${shareUrl}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [roleCategory, roleTrack, employmentType, fresherOnly, locationScope, search, companyFilter, sortBy]);

  const visibleJobs = useMemo(() => {
    const list = data?.jobs ?? [];
    if (!trackerFilter) return list;
    return list.filter((j) => (tracker[j.id]?.status ?? "new") === trackerFilter);
  }, [data?.jobs, tracker, trackerFilter]);

  const appliedCount = useMemo(
    () => Object.values(tracker).filter((t) => ["applied", "interview", "offer"].includes(t.status)).length,
    [tracker]
  );

  const visibleTrackButtons =
    roleCategory === "non-tech"
      ? NON_TECH_TRACKS
      : roleCategory === "tech"
        ? TECH_TRACKS
        : [
            { id: "" as const, label: "All Tracks" },
            ...TECH_TRACKS.slice(1, 5),
            ...NON_TECH_TRACKS.slice(1),
          ];

  return (
    <div className="flex-1 text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 py-6">
        {/* Hero Banner */}
        <section className="mb-6 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-surface-900 via-surface-900 to-emerald-950/25 p-6 shadow-xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35">
                  <GraduationCap className="h-3.5 w-3.5" />
                  VTU &amp; Bengaluru Student Career Portal
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 ring-1 ring-cyan-500/35">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  100% Genuine Official ATS APIs
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/35">
                  <IndianRupee className="h-3 w-3" />
                  Tech &amp; Non-Tech • Intern &gt;₹10k • FTE ≥5 LPA
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Real-Time VTU &amp; Bengaluru Jobs Portal
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                Built to share with college friends across <strong>every branch (Tech &amp; Non-Tech)</strong>. Every single opening is fetched live from <strong>{data?.counts.boardsChecked ?? 45} official company ATS boards</strong> (Greenhouse, Lever &amp; Ashby) — zero fake listings, zero scraped middlemen, direct official apply links, and a 100% private per-browser Resume Vault supporting both Tech &amp; Non-Tech resumes.
              </p>
            </div>

            {data && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-emerald-300">{data.counts.totalLiveJobs}</div>
                  <div className="text-[11px] text-slate-400">Live Official Roles</div>
                </div>
                <div className="rounded-xl border border-cyan-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-cyan-300">{data.counts.techRoles}</div>
                  <div className="text-[11px] text-slate-400">Tech Roles</div>
                </div>
                <div className="rounded-xl border border-amber-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-amber-300">{data.counts.nonTechRoles}</div>
                  <div className="text-[11px] text-slate-400">Non-Tech Roles</div>
                </div>
                <div className="rounded-xl border border-violet-500/25 bg-surface-950/80 px-3.5 py-2.5 text-center">
                  <div className="font-mono text-xl font-bold text-violet-300">{appliedCount}</div>
                  <div className="text-[11px] text-slate-400">My Applied</div>
                </div>
              </div>
            )}
          </div>

          {/* Search + Resume Vault + Share With Friends */}
          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 lg:max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Social Media, Marketing, Sales, React, QA, Razorpay, Paytm, CRED..."
                className="w-full rounded-xl border border-slate-700 bg-surface-950 py-2.5 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setVaultOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-500/40 transition hover:bg-cyan-500/25"
              >
                <Lock className="h-3.5 w-3.5" />
                {activeProfile.resumeFileName
                  ? `Vault: ${activeProfile.label.slice(0, 18)}`
                  : "Upload Resume / Private Vault"}
              </button>

              <button
                type="button"
                onClick={copySharePortalLink}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
              >
                {shareCopied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                {shareCopied ? "Link Copied!" : "Share Link"}
              </button>

              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                WhatsApp Friends
              </a>

              <button
                type="button"
                onClick={() => loadJobs(true)}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-surface-950 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                {refreshing ? "Syncing..." : "Live Sync"}
              </button>
            </div>
          </div>

          {/* 1-Click VTU Branch & Career Stream Presets */}
          <div className="mt-4 border-t border-slate-800/80 pt-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-300">
                Quick VTU Branch / Career Track Match (1-click for any student):
              </span>
              {activePresetId && (
                <button
                  type="button"
                  onClick={() => {
                    setActivePresetId("");
                    setPresetSkills("");
                    setRoleCategory("");
                    setRoleTrack("");
                  }}
                  className="text-cyan-400 hover:underline"
                >
                  Clear preset
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VTU_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyVtuPreset(preset)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      active
                        ? preset.category === "non-tech"
                          ? "bg-amber-400 text-slate-950"
                          : "bg-cyan-400 text-slate-950"
                        : preset.category === "non-tech"
                          ? "border border-amber-500/25 bg-amber-500/5 text-amber-200/90 hover:border-amber-400/50"
                          : "border border-cyan-500/25 bg-cyan-500/5 text-cyan-200/90 hover:border-cyan-400/50"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Private Multi-Resume Vault Drawer (Browser-Only) */}
          {vaultOpen && (
            <div className="mt-5 rounded-2xl border border-cyan-500/30 bg-surface-950/95 p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                    <UserCheck className="h-4 w-4 text-cyan-400" />
                    My Private Multi-Resume Vault (100% Local to Your Browser)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Store separate <strong>Tech</strong> &amp; <strong>Non-Tech</strong> resumes privately on your device. Uploading a PDF auto-extracts your skills in RAM (zero server storage) and immediately re-ranks all live jobs for you.
                  </p>
                </div>
                {vaultToast && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {vaultToast}
                  </span>
                )}
              </div>

              {/* Multi-Profile Tabs */}
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {vault.profiles.map((slot) => {
                  const isCurrent = slot.id === activeProfile.id;
                  return (
                    <div
                      key={slot.id}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                        isCurrent
                          ? "bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/50"
                          : "border border-slate-800 bg-surface-900 text-slate-400 hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          persistVault({ ...vault, activeProfileId: slot.id });
                          if (slot.preferredCategory === "tech" || slot.preferredCategory === "non-tech") {
                            setRoleCategory(slot.preferredCategory);
                            setRoleTrack("");
                          }
                        }}
                      >
                        {slot.label}
                        {slot.resumeFileName ? " ✓" : ""}
                      </button>
                      {vault.profiles.length > 1 && (
                        <button
                          type="button"
                          title="Delete profile"
                          onClick={() => deleteProfileSlot(slot.id)}
                          className="ml-1 text-slate-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={addCustomProfileSlot}
                  className="inline-flex items-center gap-1 rounded-xl border border-dashed border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-cyan-500/50 hover:text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Resume Slot
                </button>
              </div>

              {/* PDF Upload & Instant Skill Extraction */}
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-emerald-500/40 bg-emerald-950/15 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-400" />
                  {parsingResume ? (
                    <span className="inline-flex items-center gap-1.5 text-cyan-300">
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Reading PDF &amp; detecting Tech / Non-Tech skills (stateless, private)...
                    </span>
                  ) : activeProfile.resumeFileName ? (
                    <span>
                      Active PDF: <strong className="text-emerald-300">{activeProfile.resumeFileName}</strong> — stored locally on your device
                    </span>
                  ) : (
                    <span>Upload your Tech or Non-Tech Resume PDF to auto-detect skills &amp; match live roles instantly</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {activeProfile.resumeDataUrl && (
                    <a
                      href={activeProfile.resumeDataUrl}
                      download={activeProfile.resumeFileName || "resume.pdf"}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      Download PDF
                    </a>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-300">
                    <Upload className="h-3.5 w-3.5" />
                    Upload &amp; Auto-Match PDF
                    <input
                      type="file"
                      accept=".pdf"
                      className="hidden"
                      onChange={(e) => handleResumePdfUpload(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>

              {/* Profile Name + Track Selector */}
              <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <input
                  type="text"
                  placeholder="Profile label (e.g. Non-Tech Marketing Resume)"
                  value={activeProfile.label}
                  onChange={(e) => updateActiveProfile({ label: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <select
                  aria-label="Profile Track Focus"
                  value={activeProfile.preferredCategory}
                  onChange={(e) =>
                    updateActiveProfile({ preferredCategory: e.target.value as "all" | RoleCategory })
                  }
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white focus:border-cyan-500 focus:outline-none"
                >
                  <option value="all">Track Focus: Both Tech &amp; Non-Tech</option>
                  <option value="tech">Track Focus: Tech / Engineering</option>
                  <option value="non-tech">Track Focus: Non-Tech (Social, Marketing, Sales, Ops, Design)</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Or paste resume text & click Auto-Detect..."
                    value={pasteResumeText}
                    onChange={(e) => setPasteResumeText(e.target.value)}
                    className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={parsingResume || pasteResumeText.trim().length < 20}
                    onClick={() => {
                      void runStatelessResumeParse({ text: pasteResumeText.trim() });
                      setPasteResumeText("");
                    }}
                    className="rounded-xl bg-cyan-500/20 px-3 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-500/40 hover:bg-cyan-500/30 disabled:opacity-40"
                  >
                    Detect
                  </button>
                </div>
              </div>

              {/* Contact & College Fields */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <input
                  type="text"
                  placeholder="Full Name (private)"
                  value={activeProfile.name}
                  onChange={(e) => updateActiveProfile({ name: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="email"
                  placeholder="Email (private)"
                  value={activeProfile.email}
                  onChange={(e) => updateActiveProfile({ email: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="tel"
                  placeholder="Phone (private)"
                  value={activeProfile.phone}
                  onChange={(e) => updateActiveProfile({ phone: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="LinkedIn URL"
                  value={activeProfile.linkedinUrl}
                  onChange={(e) => updateActiveProfile({ linkedinUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="Portfolio / Instagram / Behance / Live App URL"
                  value={activeProfile.portfolioUrl}
                  onChange={(e) => updateActiveProfile({ portfolioUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="url"
                  placeholder="GitHub URL (optional)"
                  value={activeProfile.githubUrl}
                  onChange={(e) => updateActiveProfile({ githubUrl: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="College (e.g. VTU Affiliated College, Bengaluru)"
                  value={activeProfile.college}
                  onChange={(e) => updateActiveProfile({ college: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Branch & Semester (e.g. 8th Sem B.E. AI & ML / CSE / MBA)"
                  value={activeProfile.branch}
                  onChange={(e) => updateActiveProfile({ branch: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="CGPA / Percentage (optional)"
                  value={activeProfile.cgpa}
                  onChange={(e) => updateActiveProfile({ cgpa: e.target.value })}
                  className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                />
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Skills (comma-separated — ranks live jobs)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g. Social Media, Instagram Reels, Lead Gen, Figma — or Python, React, TypeScript, QA..."
                    value={activeProfile.skillsText}
                    onChange={(e) => updateActiveProfile({ skillsText: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Experience / Internships / Client Work
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Brief summary of internships, freelance/agency projects, or key metrics..."
                    value={activeProfile.experienceSummary}
                    onChange={(e) => updateActiveProfile({ experienceSummary: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                    Key Projects / Campaigns / Results
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Live apps, campaign reach/views, hackathons, or leadership roles..."
                    value={activeProfile.projectsSummary}
                    onChange={(e) => updateActiveProfile({ projectsSummary: e.target.value })}
                    className="w-full rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Primary Category Tabs (All / Tech / Non-Tech) + Level + Location + Sort */}
        <section className="mb-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Tech vs Non-Tech First-Class Switcher */}
            <div className="inline-flex rounded-xl bg-surface-900 p-1 ring-1 ring-slate-800">
              <button
                type="button"
                onClick={() => {
                  setRoleCategory("");
                  setRoleTrack("");
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  roleCategory === ""
                    ? "bg-white text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                All Roles {data ? `(${data.counts.totalLiveJobs})` : ""}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleCategory("tech");
                  setRoleTrack("");
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  roleCategory === "tech"
                    ? "bg-cyan-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Tech &amp; Eng {data ? `(${data.counts.techRoles})` : ""}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoleCategory("non-tech");
                  setRoleTrack("");
                }}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  roleCategory === "non-tech"
                    ? "bg-amber-400 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Non-Tech (Marketing, Sales, Ops, Design) {data ? `(${data.counts.nonTechRoles})` : ""}
              </button>
            </div>

            {/* Sort & Location & Verified Pay */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Location filter"
                value={locationScope}
                onChange={(e) => setLocationScope(e.target.value as "all" | "bengaluru" | "remote")}
                className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">Bengaluru + India + Remote</option>
                <option value="bengaluru">Bengaluru Only {data ? `(${data.counts.bengaluruRoles})` : ""}</option>
                <option value="remote">Remote Only</option>
              </select>

              <select
                aria-label="Sort jobs"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "match" | "newest" | "company")}
                className="rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="match">Sort: Best Match</option>
                <option value="newest">Sort: Newest Posted</option>
                <option value="company">Sort: Company A–Z</option>
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-800 bg-surface-900 px-3 py-2 text-xs text-slate-300 hover:border-emerald-500/40">
                <input
                  type="checkbox"
                  checked={listedPayOnly}
                  onChange={(e) => setListedPayOnly(e.target.checked)}
                  className="rounded border-slate-600 bg-surface-950"
                />
                Listed Pay Only {data ? `(${data.counts.listedPayRoles})` : ""}
              </label>
            </div>
          </div>

          {/* Seniority + Tracker */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("");
                  setFresherOnly(true);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  fresherOnly && !employmentType
                    ? "bg-emerald-400 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                Internships &amp; Fresher / Entry
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("internship");
                  setFresherOnly(false);
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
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
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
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
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  !fresherOnly && !employmentType
                    ? "bg-slate-200 text-slate-950"
                    : "border border-slate-800 bg-surface-900 text-slate-300 hover:text-white"
                }`}
              >
                All Experience Levels
              </button>
              {companyFilter && (
                <button
                  type="button"
                  onClick={() => setCompanyFilter("")}
                  className="inline-flex items-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200"
                >
                  Company: {companyFilter} <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">My Tracker:</span>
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

          {/* Fine-Grained Role Tracks */}
          <div className="flex flex-wrap gap-1.5">
            {visibleTrackButtons.map((r) => (
              <button
                key={r.id || "all-tracks"}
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
        </section>

        {/* Live Genuine Openings Grid */}
        <section className="mb-10">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-white">
              <Briefcase className="h-5 w-5 text-emerald-400" />
              Verified Real-Time Openings ({visibleJobs.length})
            </h2>
            {data && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Live from {data.counts.boardsWithOpenings}/{data.counts.boardsChecked} official company ATS APIs • Synced{" "}
                {formatRelativeTime(data.fetchedAt)}
              </span>
            )}
          </div>

          {error && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs text-rose-200">
              <span>Unable to fetch live company ATS boards: {error}</span>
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
              <p className="text-sm text-slate-300">No live openings match this exact filter combination right now.</p>
              <button
                type="button"
                onClick={() => {
                  setEmploymentType("");
                  setFresherOnly(false);
                  setRoleCategory("");
                  setRoleTrack("");
                  setLocationScope("all");
                  setListedPayOnly(false);
                  setCompanyFilter("");
                  setTrackerFilter("");
                  setSearch("");
                  setActivePresetId("");
                  setPresetSkills("");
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
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ring-1 ${matchBadgeStyle(job.matchScore)}`}
                          >
                            {job.matchScore}% Match
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              job.roleCategory === "non-tech"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-cyan-500/15 text-cyan-300"
                            }`}
                          >
                            {TRACK_LABELS[job.roleTrack]}
                          </span>
                        </div>
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {job.employmentType === "internship"
                            ? "Intern"
                            : job.employmentType === "fresher-fulltime"
                              ? "Entry / Early"
                              : "Experienced"}
                        </span>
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

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span className="max-w-[180px] truncate">{job.location}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Clock className="h-3 w-3 text-cyan-400" />
                          {formatPostedLabel(job.postedAt, job.freshnessDays)}
                        </span>
                      </div>

                      {/* Company Summary */}
                      <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-300">{job.companySummary}</p>

                      {/* Honest Compensation Box */}
                      <div className="mt-3 rounded-xl border border-slate-800 bg-surface-950/90 px-3 py-2">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                          <span
                            className={`inline-flex items-center gap-1 ${
                              job.compensationSource === "listed" ? "text-emerald-300" : "text-slate-400"
                            }`}
                          >
                            <IndianRupee className="h-3 w-3" />
                            {job.compensationSource === "listed" ? "Verified in Official JD" : "Not Listed in JD"}
                          </span>
                          <span className="font-normal text-cyan-300/80">{job.ats}</span>
                        </div>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-white">
                          {job.compensationSource === "listed"
                            ? job.listedCompensation
                            : `Typical co. range: ${job.typicalCompanyRange}`}
                        </p>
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
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => openFullJd(job)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-surface-950 px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:text-white"
                          title="Read full live job description from official ATS"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Full JD
                        </button>
                        <button
                          type="button"
                          onClick={() => openApplyCopilot(job)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          AI Tailor
                        </button>
                        <a
                          href={job.applyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                          title={`Open official ${job.atsSourceLabel} apply form`}
                        >
                          Apply
                          <ExternalLink className="h-3.5 w-3.5" />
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

        {/* Section 2: Official VTU, AICTE & Verified Bengaluru Student Portals */}
        {data && data.discoveryPortals.length > 0 && (
          <section className="mb-10">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-white">
              <GraduationCap className="h-5 w-5 text-amber-400" />
              Official VTU, AICTE &amp; Verified Bengaluru Student Portals
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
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

        {/* Section 3: All Monitored Official Company ATS Boards */}
        {data && data.startups.length > 0 && (
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-white">
                <CountryFlag code="IN" className="h-3.5 w-5" />
                All {data.startups.length} Monitored Official Company ATS Boards (Click to Filter)
              </h2>
              <span className="text-xs text-slate-400">Direct official Greenhouse, Lever &amp; Ashby APIs</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {data.startups.map((st) => (
                <div
                  key={st.id}
                  className={`rounded-xl border p-3.5 transition ${
                    companyFilter === st.id
                      ? "border-emerald-400 bg-emerald-950/20"
                      : "border-slate-800/80 bg-surface-900/60 hover:border-cyan-500/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCompanyFilter(companyFilter === st.id ? "" : st.id);
                        setFresherOnly(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="text-left text-xs font-bold text-white hover:text-emerald-300"
                    >
                      {st.name}
                    </button>
                    <a
                      href={st.careersUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300 hover:text-cyan-300"
                      title={`Open official ${st.name} careers board`}
                    >
                      {st.ats} <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{st.summary}</p>
                  <div className="mt-2 font-mono text-[10px] text-emerald-300">
                    Typ. Intern: {st.typicalInternshipStipend} • FTE: {st.typicalFresherCtcLpa}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Full Live Job Description Modal */}
      {jdModalJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setJdModalJob(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-cyan-500/35 bg-surface-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                    {jdModalJob.atsSourceLabel}
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                    {TRACK_LABELS[jdModalJob.roleTrack]}
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold text-white">{jdModalJob.title}</h2>
                <p className="text-xs text-slate-400">
                  {jdModalJob.companyName} • {jdModalJob.location} •{" "}
                  {formatPostedLabel(jdModalJob.postedAt, jdModalJob.freshnessDays)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJdModalJob(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {jdLoading ? (
              <div className="my-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <RefreshCw className="h-4 w-4 animate-spin text-cyan-400" />
                Loading full official job description...
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-slate-800 bg-surface-950/85 p-3 text-xs text-slate-300">
                  <strong className="text-amber-300">About {jdModalJob.companyName}:</strong> {jdModalJob.companySummary}
                </div>
                <div className="whitespace-pre-line rounded-xl border border-slate-800 bg-surface-950/70 p-4 text-xs leading-relaxed text-slate-200">
                  {jdDetail?.fullDescription || jdModalJob.snippet || "Open the official ATS link below for full role details."}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      const target = jdModalJob;
                      setJdModalJob(null);
                      void openApplyCopilot(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Tailor Cover Letter
                  </button>
                  <a
                    href={jdModalJob.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => updateJobStatus(jdModalJob.id, "applied")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Apply Directly on Official ATS
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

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
                  AI Apply Copilot ({activeProfile.label}) • {activeJob.companyName}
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
                <span>1-Click Copy for ATS Form Fields ({activeProfile.label})</span>
                {!activeProfile.name && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveJob(null);
                      setVaultOpen(true);
                    }}
                    className="text-cyan-400 hover:underline"
                  >
                    Fill Private Vault →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "name", label: "Name", val: activeProfile.name },
                  { key: "email", label: "Email", val: activeProfile.email },
                  { key: "phone", label: "Phone", val: activeProfile.phone },
                  { key: "linkedin", label: "LinkedIn", val: activeProfile.linkedinUrl },
                  { key: "portfolio", label: "Portfolio", val: activeProfile.portfolioUrl },
                  { key: "github", label: "GitHub", val: activeProfile.githubUrl },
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
                {activeProfile.resumeDataUrl && (
                  <a
                    href={activeProfile.resumeDataUrl}
                    download={activeProfile.resumeFileName || "resume.pdf"}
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
                <span>Tailoring your {activeJob.roleCategory === "non-tech" ? "Non-Tech" : "Tech"} application for {activeJob.companyName}...</span>
              </div>
            ) : tailored ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3 text-xs text-amber-100">
                  <strong className="text-amber-300">Company &amp; Role Brief:</strong> {tailored.companyBrief}
                </div>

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

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-xs font-bold text-white">Recruiter / Hiring Manager Cold Email</label>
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

                <div className="rounded-xl border border-slate-800 bg-surface-950/70 p-3">
                  <div className="mb-1.5 text-xs font-bold text-cyan-300">Resume Tips for This Role</div>
                  <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                    {tailored.resumeTips.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>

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
                Could not generate tailored note right now — you can still apply directly on the official ATS.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
