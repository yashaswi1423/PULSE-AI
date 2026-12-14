import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeRawItem, type EntityConfig } from "@pulseai/shared";
import { heuristicEnrich } from "./enrich.js";

describe("Config-driven enrichment fallback", () => {
  it("matches entities dynamically from config without hardcoded names", () => {
    const customEntities: EntityConfig[] = [
      {
        slug: "sample-lab",
        name: "SampleLab",
        aliases: ["SL-9"],
        type: "lab",
        country: "IN",
        tier: 1,
        officialUrl: "https://samplelab.in",
        githubUrl: "https://github.com/samplelab/sl9",
        docsUrl: "https://docs.samplelab.in",
      },
    ];

    const normalized = normalizeRawItem(
      {
        title: "Announcing SL-9 open-weight coding model with MCP server support",
        url: "https://samplelab.in/blog/sl9",
        publishedAt: new Date(),
        rawText: "Bengaluru lab releases open-weight model for agents and RAG.",
      },
      {
        name: "SampleLab Blog",
        type: "rss",
        country: "IN",
        language: "en",
        tier: 1,
        authority: 100,
        regionTags: ["india", "bengaluru"],
      }
    );

    const enriched = heuristicEnrich(normalized, customEntities);
    assert.equal(enriched.section, "ai");
    assert.equal(enriched.category, "open-weight-model");
    assert.equal(enriched.indiaRelevance, 3);
    assert.equal(enriched.entities[0]?.name, "SampleLab");
    assert.equal(enriched.entities[0]?.officialUrl, "https://samplelab.in");
  });
});
