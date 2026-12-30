import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { EnrichmentResultSchema } from "./schemas.js";
import {
  loadAiDirectoryConfig,
  loadBengaluruEventsConfig,
  loadBengaluruStartupsAtsConfig,
  loadEntitiesConfig,
  loadSourcesConfig,
} from "./config.js";

describe("Zod JSON enrichment validation and declarative configs", () => {
  it("validates a strict LLM enrichment payload", () => {
    const parsed = EnrichmentResultSchema.parse({
      section: "ai",
      category: "open-weight-model",
      relevanceScore: 9,
      indiaRelevance: 3,
      summary:
        "A new Indic open-weight reasoning model launched with strong Kannada and Hindi benchmarks. Builders get low-latency API pricing and Apache-2.0 weights.",
      tags: ["indic-llm", "open-weight", "rag"],
      country: "IN",
      language: "kn",
      entities: [
        {
          name: "Sarvam AI",
          type: "lab",
          officialUrl: "https://www.sarvam.ai",
          githubUrl: "https://github.com/sarvamai",
          docsUrl: "https://docs.sarvam.ai",
        },
      ],
      isAiStartup: false,
      isBreaking: true,
      confidence: 0.94,
    });

    assert.equal(parsed.section, "ai");
    assert.equal(parsed.isBreaking, true);
    assert.equal(parsed.entities[0].officialUrl, "https://www.sarvam.ai");
  });

  it("rejects out-of-range relevance scores and invalid categories", () => {
    const result = EnrichmentResultSchema.safeParse({
      section: "ai",
      category: "invalid-cat",
      relevanceScore: 15,
      indiaRelevance: 5,
      summary: "Too short",
    });
    assert.equal(result.success, false);
  });

  it("loads and validates config/sources.yaml, entities.json, ai-directory.json, bengaluru-events.json, and bengaluru-startups-ats.json cleanly", () => {
    const configDir = path.resolve(process.cwd(), "../../config");
    const sources = loadSourcesConfig(configDir);
    const entities = loadEntitiesConfig(configDir);
    const directory = loadAiDirectoryConfig(configDir);
    const blrEvents = loadBengaluruEventsConfig(configDir);
    const blrJobs = loadBengaluruStartupsAtsConfig(configDir);

    assert.ok(sources.length >= 20);
    assert.ok(sources.some((s) => s.tier === 1 && s.country === "IN"));
    assert.ok(sources.some((s) => s.language === "kn"));
    assert.ok(entities.length >= 10);
    assert.ok(directory.length >= 30);
    assert.ok(directory.some((d) => d.category === "coding-ide"));
    assert.ok(directory.some((d) => d.category === "ai-design"));
    assert.ok(blrEvents.length >= 10);
    assert.ok(blrJobs.startups.length >= 40);
    assert.ok(blrJobs.startups.every((s) => s.minStipendK >= 10 && s.minCtcLpa >= 5));
    assert.ok(blrJobs.discoveryPortals.length >= 8);
    assert.ok(blrJobs.discoveryPortals.some((p) => p.id === "vtu-cpc"));
    assert.ok(blrJobs.discoveryPortals.some((p) => p.id === "aicte-internship"));
  });
});
