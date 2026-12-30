import crypto from "node:crypto";
import { z } from "zod";
import { loadBengaluruStartupsAtsConfig, nowUtc, type StartupAtsBoard } from "@pulseai/shared";
import { env } from "./env.js";
import { logger } from "./logger.js";

export type EmploymentType = "internship" | "fresher-fulltime" | "experienced";
export type RoleTrack = "ai-ml" | "frontend" | "fullstack" | "qa-testing" | "mobile" | "other";

export interface LiveStartupJob {
  id: string;
  companyId: string;
  companyName: string;
  companySummary: string;
  companyDomain: StartupAtsBoard["domain"];
  companyStage: string;
  companyArea: string;
  companyWebsite: string;
  companyCareersUrl: string;
  ats: StartupAtsBoard["ats"];
  title: string;
  location: string;
  department: string | null;
  employmentType: EmploymentType;
  roleTrack: RoleTrack;
  applyUrl: string;
  packageLabel: string;
  compensationSource: "listed" | "estimated_band";
  minStipendK: number;
  minCtcLpa: number;
  snippet: string;
  postedAt: string | null;
  tags: string[];
  matchScore: number;
  matchedSkills: string[];
  whyYouFit: string;
}

export interface CandidateMatchInput {
  skills: string[];
  interests: string[];
  preferInternshipsAndFresher?: boolean;
}

export const DEFAULT_ANONYMIZED_PROFILE: CandidateMatchInput = {
  skills: [
    "Python",
    "JavaScript",
    "TypeScript",
    "Java",
    "C",
    "SQL",
    "React.js",
    "Next.js",
    "HTML5",
    "CSS3",
    "Tailwind CSS",
    "UI/UX",
    "React Native",
    "Node.js",
    "Express.js",
    "REST APIs",
    "MongoDB",
    "Gemini API",
    "LLM APIs",
    "E2E Testing",
    "QA",
    "Manual & Regression Testing",
    "Git",
    "Docker",
    "Vercel",
    "Figma",
    "Framer",
    "AI/ML",
  ],
  interests: ["Healthcare AI", "AI Agents", "Full-Stack", "Frontend", "QA Automation", "Startups"],
  preferInternshipsAndFresher: true,
};

const INDIA_BLR_RE = /\b(bengaluru|bangalore|karnataka|india|ind|blr|pan[- ]india|apac)\b/i;
const STRICT_NON_INDIA_RE =
  /\b(united states|usa|us only|san francisco|new york|austin|seattle|boston|london|united kingdom|uk only|germany|berlin|france|paris|canada|toronto|americas|amer|emea|europe|australia|sydney|singapore|dublin|belgrade|tokyo|japan)\b/i;

export function isBengaluruOrIndiaLocation(location: string): boolean {
  const loc = (location || "").trim();
  if (!loc) return false;
  if (/\b(bengaluru|bangalore|karnataka|india)\b/i.test(loc)) return true;
  if (/\bremote\b/i.test(loc) && !STRICT_NON_INDIA_RE.test(loc)) return true;
  return INDIA_BLR_RE.test(loc) && !STRICT_NON_INDIA_RE.test(loc);
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyEmploymentType(title: string, commitment?: string): EmploymentType {
  const text = `${title} ${commitment ?? ""}`;
  if (/\b(intern|internship|trainee|apprentice|co-?op|student|summer analyst)\b/i.test(text)) {
    return "internship";
  }
  const isSenior =
    /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|vp|vice president|chief|architect|distinguished|group product|founding.*lead)\b/i.test(
      title
    ) ||
    /\b(sde|sdet|engineer|developer|scientist|analyst)\s*[-–]?\s*(ii|iii|iv|v|[2-6])\b/i.test(title);
  if (isSenior) return "experienced";

  const isFresherOrJunior =
    /\b(fresher|junior|jr\.?|entry|graduate|new grad|associate|sde[- ]?1|sde[- ]?i\b|level 1|engineer i\b|analyst|specialist|developer|engineer|qa|sdet|tester|designer|builder|fellow)\b/i.test(
      title
    );
  return isFresherOrJunior ? "fresher-fulltime" : "experienced";
}

export function classifyRoleTrack(title: string, department?: string | null): RoleTrack {
  const hay = `${title} ${department ?? ""}`;
  if (/\b(qa|sdet|quality|test|testing|automation.*test|manual test|regression)\b/i.test(hay)) {
    return "qa-testing";
  }
  if (/\b(react native|mobile|android|ios|flutter)\b/i.test(hay)) {
    return "mobile";
  }
  if (/\b(frontend|front[- ]end|ui\/ux|ui developer|web developer|design engineer|framer|figma|react)\b/i.test(hay)) {
    return "frontend";
  }
  if (
    /\b(ai|ml|machine learning|deep learning|llm|nlp|genai|generative|agent|agentic|computer vision|data scientist|research engineer|applied ai|prompt)\b/i.test(
      hay
    )
  ) {
    return "ai-ml";
  }
  if (
    /\b(full[- ]?stack|software engineer|software developer|sde|backend|node|python|solutions engineer|forward deployed|growth engineer|platform engineer|systems|builder)\b/i.test(
      hay
    )
  ) {
    return "fullstack";
  }
  return "other";
}

export function extractListedCompensation(text: string): {
  label: string | null;
  rejectedLowPay: boolean;
} {
  if (/\b(unpaid|no stipend|zero stipend|volunteer)\b/i.test(text)) {
    return { label: null, rejectedLowPay: true };
  }
  // Look for explicit INR monthly stipend
  const stipendMatch = text.match(/(?:₹|INR|Rs\.?)\s*([\d,]{4,6})\s*(?:[-–to]+\s*(?:₹|INR|Rs\.?)?\s*([\d,]{4,6}))?\s*(?:\/|\s*per\s*)(?:month|mo)\b/i);
  if (stipendMatch) {
    const low = Number(stipendMatch[1].replace(/,/g, ""));
    const high = stipendMatch[2] ? Number(stipendMatch[2].replace(/,/g, "")) : low;
    if (high < 10_000) return { label: null, rejectedLowPay: true };
    const fmt = (n: number) => `₹${Math.round(n / 1000)}k`;
    return {
      label: high > low ? `${fmt(low)}–${fmt(high)}/mo` : `${fmt(low)}/mo`,
      rejectedLowPay: false,
    };
  }
  // Look for explicit LPA range
  const lpaMatch = text.match(/(?:₹|INR)?\s*(\d+(?:\.\d+)?)\s*(?:[-–to]+\s*(\d+(?:\.\d+)?))?\s*LPA\b/i);
  if (lpaMatch) {
    const low = Number(lpaMatch[1]);
    const high = lpaMatch[2] ? Number(lpaMatch[2]) : low;
    if (high < 5) return { label: null, rejectedLowPay: true };
    return {
      label: high > low ? `₹${low}–₹${high} LPA` : `₹${low} LPA`,
      rejectedLowPay: false,
    };
  }
  return { label: null, rejectedLowPay: false };
}

const SKILL_MATCHERS: Array<{ label: string; regex: RegExp; weight: number }> = [
  { label: "AI/ML", regex: /\b(ai|ml|machine learning|llm|genai|agent|deep learning|nlp|model)\b/i, weight: 14 },
  { label: "React", regex: /\b(react(\.js)?|next\.?js|frontend|front[- ]end)\b/i, weight: 14 },
  { label: "JavaScript/TS", regex: /\b(javascript|typescript|html5?|css3?|web dev)\b/i, weight: 10 },
  { label: "Tailwind / UI-UX", regex: /\b(tailwind|ui\/ux|figma|framer|design system|responsive)\b/i, weight: 10 },
  { label: "QA & E2E Testing", regex: /\b(qa|sdet|e2e|end-to-end|regression|manual testing|test case|quality assurance|playwright|cypress|selenium)\b/i, weight: 15 },
  { label: "Python", regex: /\bpython\b/i, weight: 12 },
  { label: "Node.js / Express / MongoDB", regex: /\b(node\.?js|express(\.js)?|mongodb|rest\s*api|backend|api|docker|vercel)\b/i, weight: 12 },
  { label: "React Native", regex: /\b(react native|mobile app|ios|android)\b/i, weight: 10 },
  { label: "SQL / Java", regex: /\b(sql|postgres|mongodb|java)\b/i, weight: 7 },
  { label: "Healthcare AI", regex: /\b(health|healthcare|clinical|patient|hospital|medtech|medical|biotech)\b/i, weight: 16 },
];

export function scoreJobForProfile(
  job: Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit">,
  profile: CandidateMatchInput = DEFAULT_ANONYMIZED_PROFILE
): { matchScore: number; matchedSkills: string[]; whyYouFit: string } {
  const titleAndDept = `${job.title} ${job.department ?? ""}`;
  const haystack = `${titleAndDept} ${job.snippet}`;
  const profileSkillsLower = profile.skills.map((s) => s.toLowerCase()).join(" ");
  const matchedSkills: string[] = [];
  let score = 24; // Baseline for verified Bengaluru tech startup

  const isNonTechRole =
    /\b(sales|account executive|sdr|bdr|legal|counsel|accounting|audit|tax|finance|fp&a|recruiter|talent|people operations|hr\b|human resources|mechanical|electrical|hardware|manufacturing|regulatory|clinical trial|marketing|brand|procurement|supply chain|customer threat)\b/i.test(
      titleAndDept
    );

  for (const matcher of SKILL_MATCHERS) {
    if (matcher.regex.test(haystack)) {
      matchedSkills.push(matcher.label);
      // Title match counts stronger than body snippet mention
      const inTitle = matcher.regex.test(titleAndDept);
      score += inTitle ? matcher.weight : Math.round(matcher.weight * 0.55);
    }
  }

  // Also check custom user-supplied skills beyond defaults
  for (const rawSkill of profile.skills) {
    const sk = rawSkill.trim();
    if (sk.length < 2) continue;
    const esc = sk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`\\b${esc}\\b`, "i").test(haystack)) {
      if (!matchedSkills.some((m) => m.toLowerCase().includes(sk.toLowerCase()))) {
        matchedSkills.push(sk);
        score += 4;
      }
    }
  }

  // Seniority alignment for 8th-semester B.Tech AIML student
  if (job.employmentType === "internship") {
    score += 20;
  } else if (job.employmentType === "fresher-fulltime") {
    score += 12;
  } else {
    score -= 24;
  }

  // Role track alignment with candidate's core strengths
  if (isNonTechRole) {
    score -= 36;
  } else if (["frontend", "qa-testing", "ai-ml", "fullstack", "mobile"].includes(job.roleTrack)) {
    score += 14;
  } else {
    score -= 16;
  }

  // Healthcare AI bonus (directly matches resume About Me!) for tech roles only
  if (!isNonTechRole && (job.companyDomain === "healthcare-ai" || /health|medtech|clinical/i.test(profileSkillsLower))) {
    if (job.companyDomain === "healthcare-ai") score += 10;
  }

  // Bengaluru on-site / hybrid bonus
  if (/bengaluru|bangalore/i.test(job.location)) {
    score += 6;
  }

  const finalScore = Math.max(15, Math.min(98, Math.round(score)));
  const topMatched = matchedSkills.slice(0, 4);

  const reasons: string[] = [];
  if (job.employmentType === "internship") reasons.push("Internship-friendly for 8th-sem");
  else if (job.employmentType === "fresher-fulltime") reasons.push("Entry/early-career startup role");
  if (job.companyDomain === "healthcare-ai") reasons.push("Direct Healthcare AI match");
  if (topMatched.length > 0) reasons.push(`Matches ${topMatched.join(", ")}`);
  if (reasons.length === 0) reasons.push(`${job.companyArea} ${job.companyStage} startup opening`);

  return {
    matchScore: finalScore,
    matchedSkills: Array.from(new Set(matchedSkills)).slice(0, 6),
    whyYouFit: reasons.join(" • "),
  };
}

interface RawAtsJob {
  externalId: string;
  title: string;
  location: string;
  department: string | null;
  applyUrl: string;
  descriptionText: string;
  commitment?: string;
  postedAt: string | null;
}

async function fetchGreenhouseBoard(slug: string): Promise<RawAtsJob[]> {
  const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    jobs?: Array<{
      id: number | string;
      title: string;
      location?: { name?: string };
      absolute_url?: string;
      content?: string;
      updated_at?: string;
      departments?: Array<{ name?: string }>;
    }>;
  };
  return (data.jobs ?? []).map((j) => ({
    externalId: String(j.id),
    title: j.title || "Open Role",
    location: j.location?.name || "",
    department: j.departments?.[0]?.name ?? null,
    applyUrl: j.absolute_url || `https://boards.greenhouse.io/${slug}/jobs/${j.id}`,
    descriptionText: stripHtml(j.content || ""),
    postedAt: j.updated_at ?? null,
  }));
}

async function fetchLeverBoard(slug: string): Promise<RawAtsJob[]> {
  const res = await fetch(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    id: string;
    text: string;
    hostedUrl?: string;
    applyUrl?: string;
    descriptionPlain?: string;
    createdAt?: number;
    categories?: {
      location?: string;
      department?: string;
      team?: string;
      commitment?: string;
    };
  }>;
  if (!Array.isArray(data)) return [];
  return data.map((j) => ({
    externalId: j.id,
    title: j.text || "Open Role",
    location: j.categories?.location || "",
    department: j.categories?.department || j.categories?.team || null,
    applyUrl: j.applyUrl || j.hostedUrl || `https://jobs.lever.co/${slug}/${j.id}`,
    descriptionText: (j.descriptionPlain || "").replace(/\s+/g, " ").trim(),
    commitment: j.categories?.commitment,
    postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
  }));
}

async function fetchAshbyBoard(slug: string): Promise<RawAtsJob[]> {
  const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`, {
    signal: AbortSignal.timeout(7000),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    jobs?: Array<{
      id: string;
      title: string;
      location?: string;
      department?: string;
      team?: string;
      employmentType?: string;
      jobUrl?: string;
      applyUrl?: string;
      descriptionPlain?: string;
      publishedAt?: string;
    }>;
  };
  return (data.jobs ?? []).map((j) => ({
    externalId: j.id,
    title: j.title || "Open Role",
    location: j.location || "",
    department: j.department || j.team || null,
    applyUrl: j.applyUrl || j.jobUrl || `https://jobs.ashbyhq.com/${slug}/${j.id}`,
    descriptionText: (j.descriptionPlain || "").replace(/\s+/g, " ").trim(),
    commitment: j.employmentType,
    postedAt: j.publishedAt ?? null,
  }));
}

async function fetchJobsForStartup(startup: StartupAtsBoard): Promise<LiveStartupJob[]> {
  try {
    const rawJobs =
      startup.ats === "greenhouse"
        ? await fetchGreenhouseBoard(startup.slug)
        : startup.ats === "lever"
          ? await fetchLeverBoard(startup.slug)
          : await fetchAshbyBoard(startup.slug);

    const out: LiveStartupJob[] = [];
    for (const raw of rawJobs) {
      if (!isBengaluruOrIndiaLocation(raw.location)) continue;

      const comp = extractListedCompensation(`${raw.title} ${raw.descriptionText.slice(0, 1500)}`);
      if (comp.rejectedLowPay) continue;

      const employmentType = classifyEmploymentType(raw.title, raw.commitment);
      const roleTrack = classifyRoleTrack(raw.title, raw.department);

      // Keep strict ₹10k+ internship / 5+ LPA full-time thresholds
      if (employmentType === "internship" && startup.minStipendK < 10) continue;
      if (employmentType !== "internship" && startup.minCtcLpa < 5) continue;

      const packageLabel =
        comp.label ??
        (employmentType === "internship"
          ? `Est. ${startup.typicalInternshipStipend}`
          : `Est. ${startup.typicalFresherCtcLpa}`);

      const id = crypto
        .createHash("sha1")
        .update(`${startup.id}:${raw.externalId}`)
        .digest("hex")
        .slice(0, 14);

      const baseJob: Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit"> = {
        id,
        companyId: startup.id,
        companyName: startup.name,
        companySummary: startup.summary,
        companyDomain: startup.domain,
        companyStage: startup.stage,
        companyArea: startup.area,
        companyWebsite: startup.website,
        companyCareersUrl: startup.careersUrl,
        ats: startup.ats,
        title: raw.title,
        location: raw.location,
        department: raw.department,
        employmentType,
        roleTrack,
        applyUrl: raw.applyUrl,
        packageLabel,
        compensationSource: comp.label ? "listed" : "estimated_band",
        minStipendK: startup.minStipendK,
        minCtcLpa: startup.minCtcLpa,
        snippet: raw.descriptionText.slice(0, 360),
        postedAt: raw.postedAt,
        tags: startup.tags,
      };

      const scored = scoreJobForProfile(baseJob, DEFAULT_ANONYMIZED_PROFILE);
      out.push({ ...baseJob, ...scored });
    }
    return out;
  } catch (err) {
    logger.warn(
      { startup: startup.id, ats: startup.ats, err: err instanceof Error ? err.message : String(err) },
      "Startup ATS fetch failed (isolated)"
    );
    return [];
  }
}

interface CachedJobsSnapshot {
  jobs: LiveStartupJob[];
  fetchedAt: number;
  boardsChecked: number;
  boardsWithOpenings: number;
}

const CACHE_TTL_MS = 15 * 60_000; // 15 minutes in warm Fluid Compute RAM
let cachedSnapshot: CachedJobsSnapshot | null = null;
let inflightFetch: Promise<CachedJobsSnapshot> | null = null;

export async function getLiveBengaluruStartupJobs(forceRefresh = false): Promise<{
  jobs: LiveStartupJob[];
  startups: StartupAtsBoard[];
  discoveryPortals: ReturnType<typeof loadBengaluruStartupsAtsConfig>["discoveryPortals"];
  fetchedAt: string;
  boardsChecked: number;
  boardsWithOpenings: number;
}> {
  const cfg = loadBengaluruStartupsAtsConfig(env.CONFIG_DIR);

  if (!forceRefresh && cachedSnapshot && Date.now() - cachedSnapshot.fetchedAt < CACHE_TTL_MS) {
    return {
      ...cachedSnapshot,
      startups: cfg.startups,
      discoveryPortals: cfg.discoveryPortals,
      fetchedAt: new Date(cachedSnapshot.fetchedAt).toISOString(),
    };
  }

  if (!inflightFetch) {
    inflightFetch = (async () => {
      const allJobs: LiveStartupJob[] = [];
      let boardsWithOpenings = 0;
      const concurrency = 8;

      for (let i = 0; i < cfg.startups.length; i += concurrency) {
        const batch = cfg.startups.slice(i, i + concurrency);
        const results = await Promise.all(batch.map((s) => fetchJobsForStartup(s)));
        for (const list of results) {
          if (list.length > 0) boardsWithOpenings += 1;
          allJobs.push(...list);
        }
      }

      // Sort by resume match score descending, then internships/fresher first
      allJobs.sort((a, b) => {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        const rank = (t: EmploymentType) => (t === "internship" ? 2 : t === "fresher-fulltime" ? 1 : 0);
        return rank(b.employmentType) - rank(a.employmentType);
      });

      const snap: CachedJobsSnapshot = {
        jobs: allJobs,
        fetchedAt: Date.now(),
        boardsChecked: cfg.startups.length,
        boardsWithOpenings,
      };
      cachedSnapshot = snap;
      return snap;
    })().finally(() => {
      inflightFetch = null;
    });
  }

  const snap = await inflightFetch;
  return {
    ...snap,
    startups: cfg.startups,
    discoveryPortals: cfg.discoveryPortals,
    fetchedAt: new Date(snap.fetchedAt).toISOString(),
  };
}

export const TailorRequestSchema = z.object({
  job: z.object({
    companyName: z.string().trim().min(1).max(120),
    companySummary: z.string().trim().max(500).optional().default(""),
    title: z.string().trim().min(1).max(160),
    location: z.string().trim().max(100).optional().default("Bengaluru"),
    packageLabel: z.string().trim().max(100).optional().default("Competitive Startup Package"),
    employmentType: z.string().trim().max(40).optional().default("internship"),
    snippet: z.string().trim().max(500).optional(),
  }),
  candidate: z
    .object({
      name: z.string().trim().max(100).optional(),
      college: z.string().trim().max(140).optional(),
      branch: z.string().trim().max(120).optional(),
      cgpa: z.string().trim().max(20).optional(),
      skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
      experienceSummary: z.string().trim().max(900).optional(),
      projectsSummary: z.string().trim().max(900).optional(),
      githubUrl: z.string().trim().max(200).optional(),
      linkedinUrl: z.string().trim().max(200).optional(),
      portfolioUrl: z.string().trim().max(200).optional(),
    })
    .optional()
    .default({}),
});

export type TailorRequest = z.infer<typeof TailorRequestSchema>;

export interface TailorResponse {
  mode: "gemini" | "template";
  companyBrief: string;
  coverLetter: string;
  coldEmailSubject: string;
  coldEmailBody: string;
  resumeTips: string[];
  generatedAt: string;
}

export function buildTemplateTailor(input: TailorRequest): TailorResponse {
  const { job, candidate } = input;
  const name = candidate.name?.trim() || "Candidate";
  const college = candidate.college?.trim() || "New Horizon College of Engineering, Bengaluru";
  const branch = candidate.branch?.trim() || "Final-year (8th Sem) B.E. AI & ML";
  const skills = (candidate.skills?.length ? candidate.skills : DEFAULT_ANONYMIZED_PROFILE.skills).slice(0, 10).join(", ");
  const exp =
    candidate.experienceSummary?.trim() ||
    "Completed a 3-month QA/Software Testing internship at GoLookAround (E2E & regression testing on 3 live products) and built/shipped 4+ production web applications (including buildtecture.in, onenessyoga.in, and PulseAI Hub).";
  const projects = candidate.projectsSummary?.trim();
  const links = [candidate.githubUrl, candidate.linkedinUrl, candidate.portfolioUrl]
    .filter(Boolean)
    .join(" | ");

  const isIntern = job.employmentType === "internship";
  const roleAsk = isIntern ? "an internship / PPO opportunity" : "the opening";

  return {
    mode: "template",
    companyBrief: `${job.companyName} (${job.location}) — ${job.companySummary} Compensation: ${job.packageLabel}.`,
    coverLetter: `Dear ${job.companyName} Hiring Team,\n\nI am excited to apply for ${roleAsk} as ${job.title} at ${job.companyName}. As a ${branch} student at ${college}, I closely follow ${job.companyName}'s work (${job.companySummary.slice(0, 140)}) and would love to contribute from Bengaluru immediately.\n\nIn my recent work, ${exp}${projects ? ` Key projects include ${projects}.` : ""} My hands-on stack spans ${skills}, giving me the versatility to ship production UIs, test end-to-end flows reliably, and integrate AI/REST APIs quickly in a fast-moving startup environment.\n\nI would welcome a quick conversation to share my live deployments and discuss how I can add value to the ${job.companyName} team right away.${links ? `\n\nLinks: ${links}` : ""}\n\nBest regards,\n${name}`,
    coldEmailSubject: `Application: ${job.title} (${branch}, Bengaluru) — ${name}`,
    coldEmailBody: `Hi ${job.companyName} Team,\n\nI'm ${name}, an 8th-semester B.E. AI & ML student in Bengaluru applying for the ${job.title} role.\n\nQuick highlights:\n- ${exp}${projects ? `\n- Featured project: ${projects.slice(0, 180)}` : ""}\n- Core stack: ${skills}\n- Immediately available for Bengaluru on-site/hybrid startup roles.\n\nI've attached my resume below${links ? ` (${links})` : ""} and would love to connect for a quick 10-minute chat.\n\nBest,\n${name}`,
    resumeTips: [
      `Put your live deployed PulseAI Hub (Next.js + Express + Gemini AI + Vercel) at the top of Projects — startups love live production URLs.`,
      `Mirror exact keywords from ${job.companyName}'s "${job.title}" posting in your top 3 skill lines and first project bullet.`,
      `Quantify impact (e.g., "3 live products E2E tested", "4+ production websites shipped", "1,200+ live stories indexed") so recruiters scan value in 6 seconds.`,
    ],
    generatedAt: nowUtc().toISOString(),
  };
}

export async function generateTailoredApplication(input: TailorRequest): Promise<TailorResponse> {
  const fallback = buildTemplateTailor(input);
  if (!env.GEMINI_API_KEY) return fallback;

  const model = env.GEMINI_CHEAP_MODEL || "gemini-3.5-flash-lite";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const prompt = [
    "You are a Bengaluru startup career copilot. Return ONLY valid JSON with keys:",
    `{ "companyBrief": string, "coverLetter": string, "coldEmailSubject": string, "coldEmailBody": string, "resumeTips": [string, string, string] }`,
    "Keep coverLetter concise (120-160 words), authentic, specific to the company & job, never generic fluff.",
    "Keep coldEmailBody short (under 100 words), crisp, ready to send to a startup founder or hiring manager in Bengaluru.",
    `Job: ${JSON.stringify(input.job)}`,
    `Candidate: ${JSON.stringify(input.candidate)}`,
  ].join("\n");

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 900,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() ?? "";
    const first = raw.indexOf("{");
    const last = raw.lastIndexOf("}");
    if (first < 0 || last <= first) return fallback;
    const parsed = JSON.parse(raw.slice(first, last + 1)) as Partial<TailorResponse>;

    if (!parsed.coverLetter || !parsed.coldEmailBody || !parsed.coldEmailSubject) {
      return fallback;
    }

    return {
      mode: "gemini",
      companyBrief: parsed.companyBrief || fallback.companyBrief,
      coverLetter: parsed.coverLetter,
      coldEmailSubject: parsed.coldEmailSubject,
      coldEmailBody: parsed.coldEmailBody,
      resumeTips:
        Array.isArray(parsed.resumeTips) && parsed.resumeTips.length > 0
          ? parsed.resumeTips.slice(0, 4).map(String)
          : fallback.resumeTips,
      generatedAt: nowUtc().toISOString(),
    };
  } catch {
    return fallback;
  }
}
