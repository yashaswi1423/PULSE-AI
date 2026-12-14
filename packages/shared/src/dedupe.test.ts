import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeTitleSimilarity, selectPrimarySource } from "./dedupe.js";
import type { StorySourceLink } from "./schemas.js";

describe("Story deduplication and primary source selection", () => {
  it("scores paraphrased duplicate headlines high and unrelated headlines low", () => {
    const dupScore = computeTitleSimilarity(
      "Bengaluru AI Startup Raises $14M Series A for Agentic RAG Platform",
      "Bengaluru AI startup raises $14M Series A to build agentic RAG platform"
    );
    const unrelatedScore = computeTitleSimilarity(
      "Bengaluru AI Startup Raises $14M Series A for Agentic RAG Platform",
      "European regulators publish new robotics hardware safety guidelines"
    );

    assert.ok(dupScore > 0.75, `Expected dupScore > 0.75, got ${dupScore}`);
    assert.ok(unrelatedScore < 0.25, `Expected unrelatedScore < 0.25, got ${unrelatedScore}`);
  });

  it("retains the highest authority source as primary and breaks ties by earliest publishedAt", () => {
    const sources: StorySourceLink[] = [
      {
        name: "Secondary Blog",
        type: "rss",
        url: "https://blog.example.com/a",
        canonicalUrl: "https://blog.example.com/a",
        authority: 70,
        publishedAt: new Date("2026-12-13T06:00:00.000Z"),
        fetchedAt: new Date("2026-12-13T06:05:00.000Z"),
      },
      {
        name: "Official Lab Release (Later)",
        type: "changelog-diff",
        url: "https://lab.example.com/release-later",
        canonicalUrl: "https://lab.example.com/release-later",
        authority: 100,
        publishedAt: new Date("2026-12-13T07:00:00.000Z"),
        fetchedAt: new Date("2026-12-13T07:05:00.000Z"),
      },
      {
        name: "Official Lab Release (Earliest)",
        type: "rss",
        url: "https://lab.example.com/release",
        canonicalUrl: "https://lab.example.com/release",
        authority: 100,
        publishedAt: new Date("2026-12-13T06:30:00.000Z"),
        fetchedAt: new Date("2026-12-13T06:35:00.000Z"),
      },
    ];

    const primary = selectPrimarySource(sources);
    assert.equal(primary.name, "Official Lab Release (Earliest)");
  });
});
