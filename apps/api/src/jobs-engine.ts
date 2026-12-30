import crypto from "node:crypto";
import { z } from "zod";
import { extractText, getDocumentProxy } from "unpdf";
import { loadBengaluruStartupsAtsConfig, nowUtc, type StartupAtsBoard } from "@pulseai/shared";
import { env } from "./env.js";
import { logger } from "./logger.js";

export type EmploymentType = "internship" | "fresher-fulltime" | "experienced";
export type RoleCategory = "tech" | "non-tech";
export type RoleTrack =
  | "ai-ml"
  | "fullstack"
  | "frontend"
  | "qa-testing"
  | "mobile"
  | "data-analytics"
  | "core-hardware"
  | "marketing-social"
  | "sales-bd"
  | "design-creative"
  | "operations-pm"
  | "hr-finance-legal"
  | "other";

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
  atsSourceLabel: string;
  title: string;
  location: string;
  isBengaluru: boolean;
  isRemote: boolean;
  department: string | null;
  employmentType: EmploymentType;
  roleCategory: RoleCategory;
  roleTrack: RoleTrack;
  applyUrl: string;
  packageLabel: string;
  listedCompensation: string | null;
  typicalCompanyRange: string;
  compensationSource: "listed" | "estimated_band";
  minStipendK: number;
  minCtcLpa: number;
  snippet: string;
  postedAt: string | null;
  freshnessDays: number | null;
  tags: string[];
  matchScore: number;
  matchedSkills: string[];
  whyYouFit: string;
}

export interface LiveStartupJobDetail extends LiveStartupJob {
  fullDescription: string;
}

export interface CandidateMatchInput {
  skills: string[];
  preferredCategory?: "all" | "tech" | "non-tech";
  preferredTracks?: RoleTrack[];
  interests?: string[];
  preferInternshipsAndFresher?: boolean;
}

export const DEFAULT_STUDENT_PROFILE: CandidateMatchInput = {
  skills: [],
  preferredCategory: "all",
  preferInternshipsAndFresher: true,
};

// Backwards-compatible alias for existing imports
export const DEFAULT_ANONYMIZED_PROFILE = DEFAULT_STUDENT_PROFILE;

const STRICT_INDIA_RE =
  /\b(bengaluru|bangalore|karnataka|india|ind|blr|mumbai|hyderabad|pune|chennai|delhi|ncr|gurgaon|gurugram|noida|kochi|kolkata|ahmedabad|jaipur|mysuru|mysore|mangaluru|mangalore|hubli|belagavi|belgaum|pan[- ]india)\b/i;

const BENGALURU_RE = /\b(bengaluru|bangalore|karnataka|blr)\b/i;

const PURE_REMOTE_RE =
  /^remote(\s*[-–(/|]\s*(global|worldwide|anywhere|apac|asia|full[- ]?time|india))?\)?$/i;

const STRICT_NON_INDIA_RE =
  /\b(united states|usa|us only|u\.s\.|san francisco|new york|austin|seattle|boston|chicago|los angeles|denver|atlanta|miami|texas|california|nj\/pa|latam|latin america|brazil|mexico|colombia|argentina|london|united kingdom|uk only|germany|berlin|munich|france|paris|spain|madrid|italy|netherlands|amsterdam|poland|ireland|dublin|canada|toronto|vancouver|americas|amer|emea|europe|australia|sydney|melbourne|singapore|tokyo|japan|korea|seoul|israel|tel aviv|south africa|belgrade|switzerland|zurich|sweden|stockholm)\b/i;

export function isBengaluruOrIndiaLocation(location: string): boolean {
  const loc = (location || "").trim();
  if (!loc) return false;
  if (STRICT_INDIA_RE.test(loc)) return true;
  if (PURE_REMOTE_RE.test(loc)) return true;
  if (/\b(remote|anywhere)\b/i.test(loc)) {
    if (STRICT_NON_INDIA_RE.test(loc)) return false;
    return /\b(global|worldwide|apac|india|anywhere)\b/i.test(loc);
  }
  return false;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|br|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function classifyEmploymentType(title: string, commitment?: string): EmploymentType {
  const text = `${title} ${commitment ?? ""}`;
  if (/\b(intern|internship|trainee|apprentice|co-?op|student|summer analyst|campus intern)\b/i.test(text)) {
    return "internship";
  }
  const isSenior =
    /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|vp|vice president|chief|architect|distinguished|group product|founding.*lead|avp|gm\b|general manager)\b/i.test(
      title
    ) ||
    /\b(sde|sdet|engineer|developer|scientist|analyst|designer|executive|associate|specialist|manager)\s*[-–]?\s*(ii|iii|iv|v|[2-6])\b/i.test(
      title
    );
  if (isSenior) return "experienced";

  const isFresherOrJunior =
    /\b(fresher|junior|jr\.?|entry|graduate|new grad|associate|assistant|coordinator|executive|representative|sde[- ]?1|sde[- ]?i\b|level 1|engineer i\b|analyst|specialist|developer|engineer|qa|sdet|tester|designer|builder|fellow|creator|partner|sdr|bdr|adr|operations)\b/i.test(
      title
    );
  return isFresherOrJunior ? "fresher-fulltime" : "experienced";
}

const NON_TECH_TRACKS = new Set<RoleTrack>([
  "marketing-social",
  "sales-bd",
  "design-creative",
  "operations-pm",
  "hr-finance-legal",
]);

export function getRoleCategoryForTrack(track: RoleTrack): RoleCategory {
  return NON_TECH_TRACKS.has(track) ? "non-tech" : "tech";
}

function matchTrackFromText(text: string): RoleTrack | null {
  // Check clear engineering tracks first when explicitly named in title
  if (/\b(qa|sdet|quality assurance|test engineer|testing|automation.*test|manual test|regression)\b/i.test(text)) {
    return "qa-testing";
  }
  if (/\b(react native|mobile engineer|mobile developer|android|ios|flutter)\b/i.test(text)) {
    return "mobile";
  }
  if (/\b(frontend|front[- ]end|web developer|design engineer|react(\.js)?\s*(developer|engineer)|next\.?js\s*(developer|engineer))\b/i.test(text)) {
    return "frontend";
  }
  if (
    /\b(ai engineer|ml engineer|machine learning|deep learning|llm|nlp|genai|generative ai|agentic|computer vision|research engineer|research scientist|applied ai|prompt engineer|ai native|ai builder)\b/i.test(
      text
    )
  ) {
    return "ai-ml";
  }
  if (
    /\b(data scientist|data analyst|data engineer|business intelligence|bi analyst|analytics engineer|sql analyst)\b/i.test(
      text
    )
  ) {
    return "data-analytics";
  }
  if (
    /\b(embedded|firmware|hardware|mechanical|electrical|electronics|vlsi|pcb|robotics|iot engineer|fpga|silicon|mechatronics|cad\b|manufacturing)\b/i.test(
      text
    )
  ) {
    return "core-hardware";
  }
  if (
    /\b(full[- ]?stack|software engineer|software developer|sde\b|backend|back[- ]end|platform engineer|systems engineer|devops|sre\b|cloud engineer|security engineer|solutions engineer|forward deployed|growth engineer|site reliability|infrastructure engineer|developer advocate|content systems engineer)\b/i.test(
      text
    )
  ) {
    return "fullstack";
  }
  // Non-Tech tracks (equal first-class citizens!)
  if (
    /\b(social media|instagram|reels|influencer|creator|content writer|content creator|content marketing|copywrit|marketing|brand|growth|seo\b|sem\b|performance marketing|digital marketing|community|communications|pr\b|public relations|events|editorial|campaign|ads\b|traffic)\b/i.test(
      text
    )
  ) {
    return "marketing-social";
  }
  if (
    /\b(sales|business development|sdr\b|bdr\b|adr\b|account executive|account manager|account director|account development|client relations|client acquisition|lead generation|outreach|partnerships|alliances|revenue|commercial|pre-?sales|solutions consultant|deal desk)\b/i.test(
      text
    )
  ) {
    return "sales-bd";
  }
  if (
    /\b(ui\/ux|ux\b|ui designer|product designer|graphic design|brand design|visual design|video editor|motion design|illustrator|creative|art director|figma|framer|multimedia)\b/i.test(
      text
    )
  ) {
    return "design-creative";
  }
  if (
    /\b(operations|ops\b|onboarding|client coordination|project coordinator|project manager|program manager|product manager|product specialist|customer success|customer support|founder'?s office|chief of staff|strategy|business analyst|business operations|supply chain|procurement|logistics|catalog|category manager|implementation|delivery manager)\b/i.test(
      text
    )
  ) {
    return "operations-pm";
  }
  if (
    /\b(hr\b|hrbp|human resources|people partner|people experience|people operations|recruit|talent|staffing|finance|financial|accounting|accountant|ca\b|chartered accountant|tax\b|audit|fp&a|legal|counsel|compliance|payroll|workplace|admin)\b/i.test(
      text
    )
  ) {
    return "hr-finance-legal";
  }
  return null;
}

export function classifyRoleTrack(title: string, department?: string | null): RoleTrack {
  const fromTitle = matchTrackFromText(title);
  if (fromTitle) return fromTitle;
  if (department) {
    const fromDept = matchTrackFromText(department);
    if (fromDept) return fromDept;
  }
  return "other";
}

export function extractListedCompensation(text: string): {
  label: string | null;
  rejectedLowPay: boolean;
} {
  if (/\b(unpaid|no stipend|zero stipend|volunteer only)\b/i.test(text)) {
    return { label: null, rejectedLowPay: true };
  }
  const stipendMatch = text.match(
    /(?:₹|INR|Rs\.?)\s*([\d,]{4,6})\s*(?:[-–to]+\s*(?:₹|INR|Rs\.?)?\s*([\d,]{4,6}))?\s*(?:\/|\s*per\s*)(?:month|mo)\b/i
  );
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

interface SkillMatcher {
  label: string;
  category: RoleCategory;
  regex: RegExp;
  weight: number;
}

const SKILL_MATCHERS: SkillMatcher[] = [
  // Tech skills
  { label: "AI/ML", category: "tech", regex: /\b(ai|ml|machine learning|llm|genai|agent|deep learning|nlp|model)\b/i, weight: 14 },
  { label: "React / Next.js", category: "tech", regex: /\b(react(\.js)?|next\.?js|frontend|front[- ]end)\b/i, weight: 14 },
  { label: "JavaScript / TS", category: "tech", regex: /\b(javascript|typescript|html5?|css3?|web dev)\b/i, weight: 10 },
  { label: "QA & Testing", category: "tech", regex: /\b(qa|sdet|e2e|end-to-end|regression|manual testing|test case|quality assurance|playwright|cypress|selenium|bug report|issue report)\b/i, weight: 15 },
  { label: "Python", category: "tech", regex: /\bpython\b/i, weight: 12 },
  { label: "Node / Express / APIs", category: "tech", regex: /\b(node\.?js|express(\.js)?|mongodb|rest\s*api|backend|docker|vercel|microservices)\b/i, weight: 12 },
  { label: "React Native / Mobile", category: "tech", regex: /\b(react native|mobile|ios|android|flutter)\b/i, weight: 10 },
  { label: "SQL & Data", category: "tech", regex: /\b(sql|postgres|mongodb|pandas|power bi|tableau|excel|analytics|data)\b/i, weight: 10 },
  { label: "Embedded / Hardware", category: "tech", regex: /\b(embedded|firmware|iot|pcb|vlsi|verilog|matlab|robotics|hardware|cad)\b/i, weight: 14 },
  { label: "Healthcare AI", category: "tech", regex: /\b(health|healthcare|clinical|patient|hospital|medtech|medical)\b/i, weight: 12 },

  // Non-Tech skills (first-class!)
  { label: "Social Media & Instagram", category: "non-tech", regex: /\b(social media|instagram|reels|influencer|creator|community|brand|viral|campaigns?)\b/i, weight: 16 },
  { label: "Content & Video", category: "non-tech", regex: /\b(content writing|content creator|content marketing|copywrit|video|editing|shooting|storytelling|editorial|script|blog)\b/i, weight: 15 },
  { label: "Digital & Growth Marketing", category: "non-tech", regex: /\b(digital marketing|performance marketing|growth|marketing|seo|sem|ads|traffic|acquisition|funnel)\b/i, weight: 15 },
  { label: "Sales & Lead Gen", category: "non-tech", regex: /\b(sales|lead generation|cold calling|cold email|outreach|sdr|bdr|adr|account executive|account manager|partnerships|business development|crm|prospecting)\b/i, weight: 15 },
  { label: "Client & Project Coordination", category: "non-tech", regex: /\b(client communication|client|project coordination|coordination|team management|operations|onboarding|customer success|stakeholder|program management|product management)\b/i, weight: 14 },
  { label: "Figma / Framer / Design", category: "non-tech", regex: /\b(figma|framer|canva|ui\/ux|graphic design|visual design|brand design|creative|prototyping)\b/i, weight: 13 },
  { label: "HR & People Ops", category: "non-tech", regex: /\b(hr\b|hrbp|people partner|people experience|recruiting|talent acquisition|hiring|human resources)\b/i, weight: 14 },
  { label: "Finance & Legal", category: "non-tech", regex: /\b(finance|accounting|fp&a|audit|tax|legal|compliance|procurement)\b/i, weight: 14 },
];

export function scoreJobForProfile(
  job: Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit">,
  profile: CandidateMatchInput = DEFAULT_STUDENT_PROFILE
): { matchScore: number; matchedSkills: string[]; whyYouFit: string } {
  const titleAndDept = `${job.title} ${job.department ?? ""}`;
  const haystack = `${titleAndDept} ${job.snippet}`;
  const hasCustomSkills = profile.skills.length > 0;
  const profileSkillText = profile.skills.join(" ");
  const matchedSkills: string[] = [];

  let score = hasCustomSkills ? 26 : 44;

  // Match against skill matchers that the candidate actually has (or general match when browsing neutrally)
  for (const matcher of SKILL_MATCHERS) {
    const jobHas = matcher.regex.test(haystack);
    if (!jobHas) continue;
    const candidateHas = !hasCustomSkills || matcher.regex.test(profileSkillText);
    if (!candidateHas) continue;

    matchedSkills.push(matcher.label);
    const inTitle = matcher.regex.test(titleAndDept);
    if (hasCustomSkills) {
      score += inTitle ? matcher.weight : Math.round(matcher.weight * 0.6);
    } else {
      score += inTitle ? 6 : 3;
    }
  }

  // Exact custom skill token hits beyond built-in matchers
  if (hasCustomSkills) {
    for (const rawSkill of profile.skills) {
      const sk = rawSkill.trim();
      if (sk.length < 2) continue;
      const esc = sk.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(`\\b${esc}\\b`, "i");
      if (rx.test(haystack)) {
        if (!matchedSkills.some((m) => m.toLowerCase().includes(sk.toLowerCase()))) {
          matchedSkills.push(sk);
          score += rx.test(titleAndDept) ? 9 : 5;
        }
      }
    }
  }

  // Track & Tech/Non-Tech alignment (zero bias unless user chose a category/track!)
  if (profile.preferredCategory && profile.preferredCategory !== "all") {
    if (job.roleCategory === profile.preferredCategory) {
      score += 18;
    } else {
      score -= 22;
    }
  }

  if (profile.preferredTracks && profile.preferredTracks.length > 0) {
    if (profile.preferredTracks.includes(job.roleTrack)) {
      score += 14;
    }
  }

  // Student / Fresher alignment
  if (profile.preferInternshipsAndFresher !== false) {
    if (job.employmentType === "internship") score += 16;
    else if (job.employmentType === "fresher-fulltime") score += 10;
    else score -= 18;
  }

  // Bengaluru + freshness + verified pay bonuses
  if (job.isBengaluru) score += 6;
  if (job.compensationSource === "listed") score += 4;
  if (job.freshnessDays !== null && job.freshnessDays <= 14) score += 4;

  const finalScore = Math.max(15, Math.min(98, Math.round(score)));
  const topMatched = Array.from(new Set(matchedSkills)).slice(0, 4);

  const reasons: string[] = [];
  if (job.employmentType === "internship") reasons.push("Internship-friendly");
  else if (job.employmentType === "fresher-fulltime") reasons.push("Entry / Early-career role");
  if (job.compensationSource === "listed") reasons.push("Verified listed pay");
  if (job.isBengaluru) reasons.push("Bengaluru");
  if (topMatched.length > 0) reasons.push(`Matches ${topMatched.join(", ")}`);
  if (reasons.length === 0) reasons.push(`${job.companyStage} • Official ${job.atsSourceLabel}`);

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
    signal: AbortSignal.timeout(6500),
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
    signal: AbortSignal.timeout(6500),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as Array<{
    id: string;
    text: string;
    hostedUrl?: string;
    applyUrl?: string;
    descriptionPlain?: string;
    lists?: Array<{ text?: string; content?: string }>;
    createdAt?: number;
    categories?: {
      location?: string;
      department?: string;
      team?: string;
      commitment?: string;
    };
  }>;
  if (!Array.isArray(data)) return [];
  return data.map((j) => {
    const extraLists = (j.lists ?? [])
      .map((l) => `${l.text ?? ""}\n${stripHtml(l.content ?? "")}`)
      .join("\n\n");
    const fullText = `${(j.descriptionPlain || "").trim()}\n\n${extraLists}`.trim();
    return {
      externalId: j.id,
      title: j.text || "Open Role",
      location: j.categories?.location || "",
      department: j.categories?.department || j.categories?.team || null,
      applyUrl: j.applyUrl || j.hostedUrl || `https://jobs.lever.co/${slug}/${j.id}`,
      descriptionText: fullText,
      commitment: j.categories?.commitment,
      postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
    };
  });
}

async function fetchAshbyBoard(slug: string): Promise<RawAtsJob[]> {
  const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`, {
    signal: AbortSignal.timeout(6500),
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
    descriptionText: (j.descriptionPlain || "").trim(),
    commitment: j.employmentType,
    postedAt: j.publishedAt ?? null,
  }));
}

function atsLabel(ats: StartupAtsBoard["ats"]): string {
  if (ats === "greenhouse") return "Greenhouse Official API";
  if (ats === "lever") return "Lever Official API";
  return "Ashby Official API";
}

interface InternalJobRecord {
  job: LiveStartupJob;
  fullDescription: string;
}

async function fetchJobsForStartup(startup: StartupAtsBoard): Promise<InternalJobRecord[]> {
  try {
    const rawJobs =
      startup.ats === "greenhouse"
        ? await fetchGreenhouseBoard(startup.slug)
        : startup.ats === "lever"
          ? await fetchLeverBoard(startup.slug)
          : await fetchAshbyBoard(startup.slug);

    const nowMs = Date.now();
    const out: InternalJobRecord[] = [];
    for (const raw of rawJobs) {
      if (!isBengaluruOrIndiaLocation(raw.location)) continue;

      const comp = extractListedCompensation(`${raw.title} ${raw.descriptionText.slice(0, 2000)}`);
      if (comp.rejectedLowPay) continue;

      const employmentType = classifyEmploymentType(raw.title, raw.commitment);
      const roleTrack = classifyRoleTrack(raw.title, raw.department);
      const roleCategory = getRoleCategoryForTrack(roleTrack);

      // Keep strict ₹10k+ internship / 5+ LPA full-time thresholds
      if (employmentType === "internship" && startup.minStipendK < 10) continue;
      if (employmentType !== "internship" && startup.minCtcLpa < 5) continue;

      const typicalCompanyRange =
        employmentType === "internship"
          ? startup.typicalInternshipStipend
          : startup.typicalFresherCtcLpa;

      const packageLabel = comp.label
        ? comp.label
        : `Typical co. range: ${typicalCompanyRange}`;

      const isBengaluru = BENGALURU_RE.test(raw.location);
      const isRemote = /\b(remote|anywhere|wfh|work from home)\b/i.test(raw.location);
      const postedMs = raw.postedAt ? new Date(raw.postedAt).getTime() : NaN;
      const freshnessDays =
        !Number.isNaN(postedMs) && postedMs <= nowMs + 86_400_000
          ? Math.max(0, Math.floor((nowMs - postedMs) / 86_400_000))
          : null;

      const id = crypto
        .createHash("sha1")
        .update(`${startup.id}:${raw.externalId}`)
        .digest("hex")
        .slice(0, 14);

      const cleanOneLine = raw.descriptionText.replace(/\s+/g, " ").trim();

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
        atsSourceLabel: atsLabel(startup.ats),
        title: raw.title,
        location: raw.location,
        isBengaluru,
        isRemote,
        department: raw.department,
        employmentType,
        roleCategory,
        roleTrack,
        applyUrl: raw.applyUrl,
        packageLabel,
        listedCompensation: comp.label,
        typicalCompanyRange,
        compensationSource: comp.label ? "listed" : "estimated_band",
        minStipendK: startup.minStipendK,
        minCtcLpa: startup.minCtcLpa,
        snippet: cleanOneLine.slice(0, 320),
        postedAt: raw.postedAt,
        freshnessDays,
        tags: startup.tags,
      };

      const scored = scoreJobForProfile(baseJob, DEFAULT_STUDENT_PROFILE);
      out.push({
        job: { ...baseJob, ...scored },
        fullDescription: raw.descriptionText.slice(0, 4500),
      });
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
  descriptionsById: Map<string, string>;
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
      jobs: cachedSnapshot.jobs,
      startups: cfg.startups,
      discoveryPortals: cfg.discoveryPortals,
      fetchedAt: new Date(cachedSnapshot.fetchedAt).toISOString(),
      boardsChecked: cachedSnapshot.boardsChecked,
      boardsWithOpenings: cachedSnapshot.boardsWithOpenings,
    };
  }

  if (!inflightFetch) {
    inflightFetch = (async () => {
      const allJobs: LiveStartupJob[] = [];
      const descriptionsById = new Map<string, string>();
      let boardsWithOpenings = 0;
      const concurrency = 12;

      for (let i = 0; i < cfg.startups.length; i += concurrency) {
        const batch = cfg.startups.slice(i, i + concurrency);
        const results = await Promise.all(batch.map((s) => fetchJobsForStartup(s)));
        for (const list of results) {
          if (list.length > 0) boardsWithOpenings += 1;
          for (const rec of list) {
            allJobs.push(rec.job);
            descriptionsById.set(rec.job.id, rec.fullDescription);
          }
        }
      }

      allJobs.sort((a, b) => {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        const rank = (t: EmploymentType) => (t === "internship" ? 2 : t === "fresher-fulltime" ? 1 : 0);
        return rank(b.employmentType) - rank(a.employmentType);
      });

      const snap: CachedJobsSnapshot = {
        jobs: allJobs,
        descriptionsById,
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
    jobs: snap.jobs,
    startups: cfg.startups,
    discoveryPortals: cfg.discoveryPortals,
    fetchedAt: new Date(snap.fetchedAt).toISOString(),
    boardsChecked: snap.boardsChecked,
    boardsWithOpenings: snap.boardsWithOpenings,
  };
}

export async function getLiveJobDetailById(jobId: string): Promise<LiveStartupJobDetail | null> {
  await getLiveBengaluruStartupJobs(false);
  if (!cachedSnapshot) return null;
  const job = cachedSnapshot.jobs.find((j) => j.id === jobId);
  if (!job) return null;
  return {
    ...job,
    fullDescription: cachedSnapshot.descriptionsById.get(jobId) || job.snippet,
  };
}

// -----------------------------------------------------------------------------
// Stateless Resume PDF / Text Skill & Track Extractor (Zero Server Storage)
// -----------------------------------------------------------------------------

export const ParseResumeSchema = z
  .object({
    pdfBase64: z.string().min(20).max(5_000_000).optional(),
    text: z.string().min(15).max(50_000).optional(),
  })
  .refine((d) => Boolean(d.pdfBase64 || d.text), {
    message: "Provide either pdfBase64 or text",
  });

export interface ParsedResumeProfile {
  detectedCategory: "tech" | "non-tech" | "hybrid";
  suggestedTracks: RoleTrack[];
  extractedSkills: string[];
  experienceSummary: string;
  projectsSummary: string;
  wordCount: number;
}

const RESUME_SKILL_CATALOG: Array<{ skill: string; category: RoleCategory; track: RoleTrack; regex: RegExp }> = [
  // Tech
  { skill: "Python", category: "tech", track: "ai-ml", regex: /\bpython\b/i },
  { skill: "AI/ML", category: "tech", track: "ai-ml", regex: /\b(artificial intelligence|machine learning|deep learning|ai\s*&\s*ml|aiml|llm|gemini api|openai|nlp|rag)\b/i },
  { skill: "JavaScript", category: "tech", track: "frontend", regex: /\bjavascript\b/i },
  { skill: "TypeScript", category: "tech", track: "fullstack", regex: /\btypescript\b/i },
  { skill: "React.js", category: "tech", track: "frontend", regex: /\breact(\.js)?\b/i },
  { skill: "Next.js", category: "tech", track: "fullstack", regex: /\bnext\.?js\b/i },
  { skill: "Tailwind CSS", category: "tech", track: "frontend", regex: /\btailwind\b/i },
  { skill: "HTML5 & CSS3", category: "tech", track: "frontend", regex: /\bhtml5?\b/i },
  { skill: "React Native", category: "tech", track: "mobile", regex: /\breact native\b/i },
  { skill: "Flutter", category: "tech", track: "mobile", regex: /\bflutter\b/i },
  { skill: "Node.js", category: "tech", track: "fullstack", regex: /\bnode\.?js\b/i },
  { skill: "Express.js", category: "tech", track: "fullstack", regex: /\bexpress(\.js)?\b/i },
  { skill: "REST APIs", category: "tech", track: "fullstack", regex: /\brest\s*apis?\b/i },
  { skill: "MongoDB", category: "tech", track: "fullstack", regex: /\bmongodb\b/i },
  { skill: "SQL", category: "tech", track: "data-analytics", regex: /\b(sql|mysql|postgresql|postgres)\b/i },
  { skill: "Java", category: "tech", track: "fullstack", regex: /\bjava\b(?!script)/i },
  { skill: "C / C++", category: "tech", track: "core-hardware", regex: /\b(c\+\+|embedded c)\b/i },
  { skill: "Docker", category: "tech", track: "fullstack", regex: /\bdocker\b/i },
  { skill: "Git & GitHub", category: "tech", track: "fullstack", regex: /\b(git\b|github)\b/i },
  { skill: "Vercel / Cloud", category: "tech", track: "fullstack", regex: /\b(vercel|aws|gcp|azure|cloud)\b/i },
  { skill: "QA & Software Testing", category: "tech", track: "qa-testing", regex: /\b(software testing|qa\b|e2e|manual testing|regression testing|playwright|selenium|cypress|issue reports|bug report)\b/i },
  { skill: "Data Analytics / Power BI", category: "tech", track: "data-analytics", regex: /\b(power bi|tableau|pandas|numpy|data analysis|data science)\b/i },
  { skill: "Embedded / IoT / VLSI", category: "tech", track: "core-hardware", regex: /\b(embedded|arduino|raspberry pi|verilog|vlsi|matlab|pcb|iot)\b/i },

  // Non-Tech
  { skill: "Social Media Management", category: "non-tech", track: "marketing-social", regex: /\b(social media|instagram management|account management|social marketing)\b/i },
  { skill: "Instagram Reels & Posts", category: "non-tech", track: "marketing-social", regex: /\b(reels|instagram|posts|followers|views|reach)\b/i },
  { skill: "Content Writing & Creation", category: "non-tech", track: "marketing-social", regex: /\b(content creator|content writing|copywriting|blogging|storytelling)\b/i },
  { skill: "Video Shooting & Editing", category: "non-tech", track: "design-creative", regex: /\b(video shooting|video editing|premiere|capcut|davinci|after effects)\b/i },
  { skill: "Digital & Growth Marketing", category: "non-tech", track: "marketing-social", regex: /\b(digital marketing|performance marketing|campaign|seo\b|sem\b|growth marketing|meta ads|google ads)\b/i },
  { skill: "Lead Generation & Sales", category: "non-tech", track: "sales-bd", regex: /\b(lead generation|sales|enquiry calls|outreach|prospecting|business development|b2b|b2c)\b/i },
  { skill: "Cold Calling & Emailing", category: "non-tech", track: "sales-bd", regex: /\b(cold calling|cold emailing|cold email|client research)\b/i },
  { skill: "Client Communication", category: "non-tech", track: "operations-pm", regex: /\b(client communication|client coordination|client projects|account management|stakeholder)\b/i },
  { skill: "Project Coordination", category: "non-tech", track: "operations-pm", regex: /\b(project coordination|team management|core team|event management|operations|program management)\b/i },
  { skill: "Figma", category: "non-tech", track: "design-creative", regex: /\bfigma\b/i },
  { skill: "Framer", category: "non-tech", track: "design-creative", regex: /\bframer\b/i },
  { skill: "Canva / Graphic Design", category: "non-tech", track: "design-creative", regex: /\b(canva|photoshop|illustrator|graphic design|ui\/ux)\b/i },
  { skill: "HR & Recruitment", category: "non-tech", track: "hr-finance-legal", regex: /\b(human resources|recruitment|talent acquisition|hr\b|onboarding)\b/i },
  { skill: "Finance & Excel", category: "non-tech", track: "hr-finance-legal", regex: /\b(financial modeling|accounting|tally|excel|finance)\b/i },
];

export function extractResumeProfileFromText(rawText: string): ParsedResumeProfile {
  const clean = rawText.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  const words = clean.split(/\s+/).filter(Boolean);

  const extractedSkills: string[] = [];
  const trackHits = new Map<RoleTrack, number>();
  let techScore = 0;
  let nonTechScore = 0;

  for (const item of RESUME_SKILL_CATALOG) {
    if (item.regex.test(clean)) {
      extractedSkills.push(item.skill);
      trackHits.set(item.track, (trackHits.get(item.track) ?? 0) + 1);
      if (item.category === "tech") techScore += 1;
      else nonTechScore += 1;
    }
  }

  let detectedCategory: "tech" | "non-tech" | "hybrid" = "hybrid";
  if (nonTechScore >= techScore + 2 || (nonTechScore >= 4 && techScore <= 2)) {
    detectedCategory = "non-tech";
  } else if (techScore >= nonTechScore + 2 || (techScore >= 4 && nonTechScore <= 2)) {
    detectedCategory = "tech";
  }

  const suggestedTracks = Array.from(trackHits.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([track]) => track)
    .slice(0, 4);

  // Extract concise non-PII lines for experience / projects preview (strip email/phone lines)
  const safeLines = clean
    .split("\n")
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length >= 25 &&
        l.length <= 220 &&
        !/@/.test(l) &&
        !/(\+91|\b\d{10}\b|\b\d{5}\s\d{5}\b)/.test(l) &&
        !/^(summary|experience|skills|education|projects|key results|leadership)/i.test(l)
    );

  const experienceSummary = safeLines.slice(0, 3).join(" ").slice(0, 420);
  const projectsSummary = safeLines.slice(3, 5).join(" ").slice(0, 360);

  return {
    detectedCategory,
    suggestedTracks,
    extractedSkills: Array.from(new Set(extractedSkills)).slice(0, 24),
    experienceSummary,
    projectsSummary,
    wordCount: words.length,
  };
}

export async function parseResumeInput(input: z.infer<typeof ParseResumeSchema>): Promise<ParsedResumeProfile> {
  if (input.text) {
    return extractResumeProfileFromText(input.text);
  }
  const base64Body = (input.pdfBase64 || "").replace(/^data:application\/pdf;base64,/i, "");
  const bytes = new Uint8Array(Buffer.from(base64Body, "base64"));
  if (bytes.byteLength > 3_500_000) {
    throw new Error("PDF exceeds 3.5 MB limit");
  }
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return extractResumeProfileFromText(text || "");
}

// -----------------------------------------------------------------------------
// AI Application Tailor (Supports Both Tech & Non-Tech Resumes)
// -----------------------------------------------------------------------------

export const TailorRequestSchema = z.object({
  job: z.object({
    companyName: z.string().trim().min(1).max(120),
    companySummary: z.string().trim().max(500).optional().default(""),
    title: z.string().trim().min(1).max(160),
    location: z.string().trim().max(100).optional().default("Bengaluru"),
    packageLabel: z.string().trim().max(120).optional().default("Competitive Package"),
    employmentType: z.string().trim().max(40).optional().default("internship"),
    roleCategory: z.enum(["tech", "non-tech"]).optional(),
    snippet: z.string().trim().max(600).optional(),
  }),
  candidate: z
    .object({
      name: z.string().trim().max(100).optional(),
      college: z.string().trim().max(140).optional(),
      branch: z.string().trim().max(120).optional(),
      cgpa: z.string().trim().max(20).optional(),
      skills: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
      experienceSummary: z.string().trim().max(1200).optional(),
      projectsSummary: z.string().trim().max(1200).optional(),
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
  const name = candidate.name?.trim() || "Applicant";
  const college = candidate.college?.trim() || "Bengaluru";
  const branch = candidate.branch?.trim() || "Undergraduate / Early-Career Candidate";
  const isNonTech = job.roleCategory === "non-tech";
  const defaultSkills = isNonTech
    ? ["Social Media Management", "Content Creation", "Lead Generation", "Client Coordination", "Figma"]
    : ["Python", "JavaScript", "TypeScript", "React", "SQL", "Git"];
  const skills = (candidate.skills?.length ? candidate.skills : defaultSkills).slice(0, 10).join(", ");
  const exp =
    candidate.experienceSummary?.trim() ||
    (isNonTech
      ? "Hands-on experience running end-to-end social media campaigns, content creation, outreach/lead generation, and coordinating deliverables directly with clients."
      : "Hands-on experience building full-stack web applications, integrating APIs, and shipping production projects.");
  const projects = candidate.projectsSummary?.trim();
  const links = [candidate.linkedinUrl, candidate.portfolioUrl, candidate.githubUrl]
    .filter(Boolean)
    .join(" | ");

  const isIntern = job.employmentType === "internship";
  const roleAsk = isIntern ? "an internship opportunity" : "the opening";

  return {
    mode: "template",
    companyBrief: `${job.companyName} (${job.location}) — ${job.companySummary} Compensation: ${job.packageLabel}.`,
    coverLetter: `Dear ${job.companyName} Hiring Team,\n\nI am excited to apply for ${roleAsk} as ${job.title} at ${job.companyName}. As a ${branch} (${college}), I closely follow ${job.companyName}'s work and would love to contribute directly to your team.\n\nIn my recent work, ${exp}${projects ? ` Notable highlights include ${projects}.` : ""} My core strengths span ${skills}, enabling me to deliver measurable results quickly in a fast-paced startup environment.\n\nI would welcome a brief conversation to share my work and discuss how I can add immediate value to ${job.companyName}.${links ? `\n\nLinks: ${links}` : ""}\n\nBest regards,\n${name}`,
    coldEmailSubject: `Application: ${job.title} — ${name}`,
    coldEmailBody: `Hi ${job.companyName} Team,\n\nI'm ${name}, applying for the ${job.title} role (${job.location}).\n\nQuick highlights:\n- ${exp}${projects ? `\n- Highlights: ${projects.slice(0, 180)}` : ""}\n- Core skills: ${skills}\n\nI've attached my resume below${links ? ` (${links})` : ""} and would love to connect for a quick chat.\n\nBest,\n${name}`,
    resumeTips: isNonTech
      ? [
          `Lead with concrete numbers at the top of your resume (reach, views, enquiries/leads generated, conversions, or client deliverables).`,
          `Link your live portfolio, Instagram/campaign case studies, or Figma/Framer samples so hiring managers can verify your creative work in 10 seconds.`,
          `Mirror exact keywords from ${job.companyName}'s "${job.title}" posting in your summary and top 3 experience bullets.`,
        ]
      : [
          `Lead with live deployed project URLs and GitHub links — startups strongly favor verifiable shipped work.`,
          `Mirror exact stack keywords from ${job.companyName}'s "${job.title}" posting in your skills section and first project bullet.`,
          `Quantify outcomes (latency, users, test coverage, features shipped) so recruiters grasp impact in 6 seconds.`,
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
    "You are an Indian college & Bengaluru startup career copilot supporting BOTH Tech and Non-Tech roles (Social Media, Marketing, Content, Sales, Ops, Design, HR, Engineering, AI/ML, QA).",
    "Return ONLY valid JSON with keys:",
    `{ "companyBrief": string, "coverLetter": string, "coldEmailSubject": string, "coldEmailBody": string, "resumeTips": [string, string, string] }`,
    "Keep coverLetter concise (120-160 words), authentic, grounded strictly in the candidate's real background and the company/job details.",
    "Keep coldEmailBody crisp (under 100 words), ready to send to a startup founder or hiring manager.",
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
