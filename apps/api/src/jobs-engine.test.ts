import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildTemplateTailor,
  classifyEmploymentType,
  classifyRoleTrack,
  DEFAULT_ANONYMIZED_PROFILE,
  extractListedCompensation,
  isBengaluruOrIndiaLocation,
  scoreJobForProfile,
  TailorRequestSchema,
  type LiveStartupJob,
} from "./jobs-engine.js";

function makeBaseJob(
  overrides: Partial<Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit">> = {}
): Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit"> {
  return {
    id: "job-1",
    companyId: "sarvam",
    companyName: "Sarvam AI",
    companySummary: "India's sovereign AI lab building Indic LLMs and voice agents.",
    companyDomain: "ai",
    companyStage: "Series A",
    companyArea: "Bengaluru",
    companyWebsite: "https://www.sarvam.ai",
    companyCareersUrl: "https://www.sarvam.ai/careers",
    ats: "ashby",
    title: "AI Full-Stack Engineer Intern",
    location: "Bengaluru, India",
    department: "Engineering",
    employmentType: "internship",
    roleTrack: "ai-ml",
    applyUrl: "https://jobs.ashbyhq.com/sarvam/123",
    packageLabel: "Est. ₹35k–₹60k/mo",
    compensationSource: "estimated_band",
    minStipendK: 35,
    minCtcLpa: 18,
    snippet: "Build Next.js, TypeScript, Express APIs, LLM workflows, and E2E Playwright tests.",
    postedAt: "2026-12-30T00:00:00.000Z",
    tags: ["ai", "llm"],
    ...overrides,
  };
}

describe("Bengaluru Startup Jobs Engine", () => {
  it("accepts Bengaluru, India, and open Remote locations while rejecting non-India-only locations", () => {
    assert.equal(isBengaluruOrIndiaLocation("Bengaluru, Karnataka, India"), true);
    assert.equal(isBengaluruOrIndiaLocation("Bangalore (Hybrid)"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote - United States"), false);
    assert.equal(isBengaluruOrIndiaLocation("London, United Kingdom"), false);
    assert.equal(isBengaluruOrIndiaLocation(""), false);
  });

  it("classifies internship, fresher/entry, and experienced/SDE-2/3 seniority accurately", () => {
    assert.equal(classifyEmploymentType("Software Engineer Intern"), "internship");
    assert.equal(classifyEmploymentType("AI Engineer", "Internship"), "internship");
    assert.equal(classifyEmploymentType("Frontend Engineer (SDE-1)"), "fresher-fulltime");
    assert.equal(classifyEmploymentType("QA Automation Engineer"), "fresher-fulltime");
    assert.equal(classifyEmploymentType("SDE 2 - Backend"), "experienced");
    assert.equal(classifyEmploymentType("Software Engineer III"), "experienced");
    assert.equal(classifyEmploymentType("Senior Staff ML Engineer"), "experienced");
  });

  it("classifies role tracks accurately", () => {
    assert.equal(classifyRoleTrack("SDET / QA Automation Intern"), "qa-testing");
    assert.equal(classifyRoleTrack("React Native Developer"), "mobile");
    assert.equal(classifyRoleTrack("Frontend UI/UX Engineer"), "frontend");
    assert.equal(classifyRoleTrack("Applied AI / LLM Engineer"), "ai-ml");
    assert.equal(classifyRoleTrack("Full-Stack Software Engineer"), "fullstack");
    assert.equal(classifyRoleTrack("Enterprise Account Executive"), "other");
  });

  it("enforces >₹10k stipend and >=5 LPA compensation thresholds and rejects unpaid roles", () => {
    assert.equal(extractListedCompensation("Unpaid internship opportunity").rejectedLowPay, true);
    assert.equal(extractListedCompensation("Stipend: ₹8,000/month").rejectedLowPay, true);
    assert.equal(extractListedCompensation("CTC: 4.2 LPA").rejectedLowPay, true);

    const validStipend = extractListedCompensation("Monthly stipend ₹25,000 - ₹40,000/month in Bengaluru");
    assert.equal(validStipend.rejectedLowPay, false);
    assert.equal(validStipend.label, "₹25k–₹40k/mo");

    const validLpa = extractListedCompensation("Compensation: 8 - 12 LPA + ESOPs");
    assert.equal(validLpa.rejectedLowPay, false);
    assert.equal(validLpa.label, "₹8–₹12 LPA");
  });

  it("ranks matching Bengaluru tech internships far higher than SDE-3 or non-tech roles", () => {
    const internScore = scoreJobForProfile(makeBaseJob(), DEFAULT_ANONYMIZED_PROFILE);
    const healthcareIntern = scoreJobForProfile(
      makeBaseJob({
        companyName: "Dozee",
        companyDomain: "healthcare-ai",
        title: "Healthcare AI & QA Intern",
        roleTrack: "qa-testing",
        snippet: "Clinical patient monitoring, Python ML pipelines, manual & E2E testing.",
      }),
      DEFAULT_ANONYMIZED_PROFILE
    );
    const seniorNonTech = scoreJobForProfile(
      makeBaseJob({
        title: "Senior Account Executive - Enterprise Sales",
        department: "Sales",
        employmentType: "experienced",
        roleTrack: "other",
        snippet: "Close enterprise SaaS contracts across India.",
      }),
      DEFAULT_ANONYMIZED_PROFILE
    );

    assert.ok(internScore.matchScore >= 75, `expected >=75, got ${internScore.matchScore}`);
    assert.ok(healthcareIntern.matchScore >= 80, `expected >=80, got ${healthcareIntern.matchScore}`);
    assert.ok(seniorNonTech.matchScore <= 35, `expected <=35, got ${seniorNonTech.matchScore}`);
    assert.ok(healthcareIntern.whyYouFit.includes("Healthcare AI"));
  });

  it("validates tailor payloads with Zod and embeds project highlights in fallback templates", () => {
    const bad = TailorRequestSchema.safeParse({ job: { companyName: "" } });
    assert.equal(bad.success, false);

    const parsed = TailorRequestSchema.parse({
      job: {
        companyName: "Atlan",
        companySummary: "Active metadata & AI data platform.",
        title: "AI Native Builder - Frontend",
        location: "Bengaluru",
        packageLabel: "Est. ₹12–22 LPA",
        employmentType: "fresher-fulltime",
      },
      candidate: {
        name: "Yashaswi",
        skills: ["TypeScript", "Next.js", "Express.js", "Gemini API"],
        projectsSummary: "PulseAI Hub live full-stack AI intelligence app on Vercel",
      },
    });

    const out = buildTemplateTailor(parsed);
    assert.equal(out.mode, "template");
    assert.ok(out.coverLetter.includes("PulseAI Hub"));
    assert.ok(out.coldEmailBody.includes("PulseAI Hub"));
    assert.ok(out.companyBrief.includes("Atlan"));
    assert.equal(out.resumeTips.length, 3);
  });
});
