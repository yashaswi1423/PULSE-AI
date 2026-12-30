import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildTemplateTailor,
  classifyEmploymentType,
  classifyRoleTrack,
  extractListedCompensation,
  extractResumeProfileFromText,
  getRoleCategoryForTrack,
  isBengaluruOrIndiaLocation,
  scoreJobForProfile,
  TailorRequestSchema,
  type LiveStartupJob,
} from "./jobs-engine.js";

function makeBaseJob(
  overrides: Partial<Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit">> = {}
): Omit<LiveStartupJob, "matchScore" | "matchedSkills" | "whyYouFit"> {
  const title = overrides.title ?? "AI Full-Stack Engineer Intern";
  const department = overrides.department ?? "Engineering";
  const roleTrack = overrides.roleTrack ?? classifyRoleTrack(title, department);
  const roleCategory = overrides.roleCategory ?? getRoleCategoryForTrack(roleTrack);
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
    atsSourceLabel: "Ashby Official API",
    title,
    location: "Bengaluru, India",
    isBengaluru: true,
    isRemote: false,
    department,
    employmentType: "internship",
    roleCategory,
    roleTrack,
    applyUrl: "https://jobs.ashbyhq.com/sarvam/123",
    packageLabel: "Typical co. range: ₹35,000–₹80,000/mo",
    listedCompensation: null,
    typicalCompanyRange: "₹35,000–₹80,000/mo",
    compensationSource: "estimated_band",
    minStipendK: 35,
    minCtcLpa: 18,
    snippet: "Build Next.js, TypeScript, Express APIs, LLM workflows, and E2E Playwright tests.",
    postedAt: "2026-12-30T00:00:00.000Z",
    freshnessDays: 1,
    tags: ["ai", "llm"],
    ...overrides,
  };
}

describe("VTU & Bengaluru Live Jobs Engine (Tech + Non-Tech)", () => {
  it("accepts genuine Bengaluru/India/Global-Remote locations and rejects US/EU/LATAM remote leaks", () => {
    assert.equal(isBengaluruOrIndiaLocation("Bengaluru, Karnataka, India"), true);
    assert.equal(isBengaluruOrIndiaLocation("Bangalore (Hybrid)"), true);
    assert.equal(isBengaluruOrIndiaLocation("Mumbai, India"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote - India"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote - Global"), true);
    assert.equal(isBengaluruOrIndiaLocation("Remote - NJ/PA"), false);
    assert.equal(isBengaluruOrIndiaLocation("Remote - LATAM (Spanish)"), false);
    assert.equal(isBengaluruOrIndiaLocation("Remote - United States"), false);
    assert.equal(isBengaluruOrIndiaLocation("London, United Kingdom"), false);
    assert.equal(isBengaluruOrIndiaLocation(""), false);
  });

  it("classifies internship, entry/fresher, and experienced/SDE-2/3 seniority accurately", () => {
    assert.equal(classifyEmploymentType("Software Engineer Intern"), "internship");
    assert.equal(classifyEmploymentType("Intern - People Partner"), "internship");
    assert.equal(classifyEmploymentType("Associate, Performance Marketing"), "fresher-fulltime");
    assert.equal(classifyEmploymentType("Account Development Representative"), "fresher-fulltime");
    assert.equal(classifyEmploymentType("Onboarding Operations Specialist 1"), "fresher-fulltime");
    assert.equal(classifyEmploymentType("SDE 2 - Backend"), "experienced");
    assert.equal(classifyEmploymentType("Senior Staff ML Engineer"), "experienced");
  });

  it("classifies both Tech and Non-Tech role tracks accurately (with title priority over department)", () => {
    assert.equal(classifyRoleTrack("Creator & Social Marketing Manager"), "marketing-social");
    assert.equal(getRoleCategoryForTrack("marketing-social"), "non-tech");
    assert.equal(classifyRoleTrack("Influencer Marketing"), "marketing-social");
    assert.equal(classifyRoleTrack("Account Development Representative"), "sales-bd");
    assert.equal(classifyRoleTrack("Onboarding Operations Specialist 1"), "operations-pm");
    assert.equal(classifyRoleTrack("Product Designer (Figma / Framer)"), "design-creative");
    assert.equal(classifyRoleTrack("Intern - People Partner"), "hr-finance-legal");
    assert.equal(classifyRoleTrack("Embedded Firmware Engineer"), "core-hardware");
    assert.equal(
      classifyRoleTrack("Software Engineer, Full Stack", "People Innovation Labs"),
      "fullstack"
    );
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

  it("scores Non-Tech roles high for Non-Tech resumes and Tech roles high for Tech resumes", () => {
    const socialJob = makeBaseJob({
      companyName: "CRED",
      title: "Social Media & Influencer Marketing Associate",
      department: "Brand & Growth",
      employmentType: "fresher-fulltime",
      snippet: "Manage Instagram reels, content creation, creator campaigns, Figma visuals, and brand growth.",
    });
    const techJob = makeBaseJob({
      companyName: "Sarvam AI",
      title: "AI Full-Stack Engineer Intern",
      department: "Engineering",
      employmentType: "internship",
      snippet: "Build Next.js, TypeScript, Express APIs, Python LLM workflows, and E2E Playwright tests.",
    });

    const nonTechProfile = {
      skills: [
        "Social Media Management",
        "Instagram Reels",
        "Content Creation",
        "Digital Marketing",
        "Lead Generation",
        "Client Communication",
        "Figma",
      ],
      preferredCategory: "non-tech" as const,
      preferInternshipsAndFresher: true,
    };
    const techProfile = {
      skills: ["Python", "TypeScript", "Next.js", "Express.js", "QA", "AI/ML"],
      preferredCategory: "tech" as const,
      preferInternshipsAndFresher: true,
    };

    const ntOnSocial = scoreJobForProfile(socialJob, nonTechProfile);
    const ntOnTech = scoreJobForProfile(techJob, nonTechProfile);
    assert.ok(ntOnSocial.matchScore >= 80, `Non-tech student on social role expected >=80, got ${ntOnSocial.matchScore}`);
    assert.ok(ntOnSocial.matchScore > ntOnTech.matchScore + 25, "Non-tech student should rank social role far above coding role");

    const tOnTech = scoreJobForProfile(techJob, techProfile);
    const tOnSocial = scoreJobForProfile(socialJob, techProfile);
    assert.ok(tOnTech.matchScore >= 80, `Tech student on AI intern expected >=80, got ${tOnTech.matchScore}`);
    assert.ok(tOnTech.matchScore > tOnSocial.matchScore + 25, "Tech student should rank coding role far above marketing role");
  });

  it("extracts Tech and Non-Tech resume skills statelessly while stripping email/phone PII", () => {
    const nonTechText = `
      Sample Candidate
      Social Media Manager | Content Creator | Client Coordination
      +91 98765 43210 | sample@example.com | Bengaluru
      Ran Instagram management, reels and posts, digital marketing, content writing, video shooting, and basic video editing.
      Handled lead generation, cold calling, cold emailing, client communication, project coordination, Figma, and Framer.
    `;
    const parsedNt = extractResumeProfileFromText(nonTechText);
    assert.equal(parsedNt.detectedCategory, "non-tech");
    assert.ok(parsedNt.extractedSkills.includes("Social Media Management"));
    assert.ok(parsedNt.extractedSkills.includes("Lead Generation & Sales"));
    assert.ok(parsedNt.extractedSkills.includes("Figma"));
    assert.ok(parsedNt.suggestedTracks.includes("marketing-social"));
    assert.equal(parsedNt.experienceSummary.includes("@"), false);
    assert.equal(parsedNt.experienceSummary.includes("98765"), false);

    const techText = `
      Full-Stack Developer
      Python, TypeScript, React.js, Next.js, Node.js, Express.js, MongoDB, Docker, QA & E2E Testing, AI & ML.
    `;
    const parsedTech = extractResumeProfileFromText(techText);
    assert.equal(parsedTech.detectedCategory, "tech");
    assert.ok(parsedTech.extractedSkills.includes("TypeScript"));
    assert.ok(parsedTech.extractedSkills.includes("Next.js"));
  });

  it("validates tailor payloads with Zod and generates domain-tailored fallback tips without personal PII", () => {
    const bad = TailorRequestSchema.safeParse({ job: { companyName: "" } });
    assert.equal(bad.success, false);

    const nonTechParsed = TailorRequestSchema.parse({
      job: {
        companyName: "CRED",
        companySummary: "Design-first fintech unicorn.",
        title: "Influencer Marketing",
        location: "Bengaluru",
        packageLabel: "Typical co. range: ₹18–₹30 LPA",
        employmentType: "fresher-fulltime",
        roleCategory: "non-tech",
      },
      candidate: {
        skills: ["Social Media Management", "Instagram Reels", "Content Creation"],
        experienceSummary: "Managed Instagram campaigns reaching 3-4 lakh people and 100+ enquiry calls.",
      },
    });

    const out = buildTemplateTailor(nonTechParsed);
    assert.equal(out.mode, "template");
    assert.ok(out.coverLetter.includes("3-4 lakh"));
    assert.ok(out.resumeTips[0].toLowerCase().includes("reach") || out.resumeTips[0].toLowerCase().includes("numbers"));
    assert.equal(out.coverLetter.includes("GoLookAround"), false);
    assert.equal(out.coverLetter.includes("New Horizon"), false);
  });
});
