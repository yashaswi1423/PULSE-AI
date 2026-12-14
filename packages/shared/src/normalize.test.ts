import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canonicalizeUrl, extractCandidateOfficialUrls, hashUrl } from "./url.js";
import { normalizeRawItem } from "./normalize.js";
import { classifyTier, computeRankingScore } from "./region.js";

describe("URL canonicalization and hashing", () => {
  it("strips tracking query params, normalizes host/slash, and hashes deterministically", () => {
    const a = canonicalizeUrl(
      "HTTPS://Example.COM/blog/post/?utm_source=x&utm_medium=social&id=42&ref=hn#top"
    );
    const b = canonicalizeUrl("https://example.com/blog/post?id=42");

    assert.equal(a, "https://example.com/blog/post?id=42");
    assert.equal(b, "https://example.com/blog/post?id=42");
    assert.equal(hashUrl(a), hashUrl(b));
  });

  it("extracts official site, GitHub repo, and docs links from raw text", () => {
    const links = extractCandidateOfficialUrls(
      "Check out our repo at https://github.com/sarvamai/indic-eval and docs at https://docs.sarvam.ai plus https://www.sarvam.ai/launch.",
      "https://news.ycombinator.com/item?id=12345"
    );
    assert.equal(links.githubUrl, "https://github.com/sarvamai/indic-eval");
    assert.equal(links.docsUrl, "https://docs.sarvam.ai");
    assert.equal(links.officialUrl, "https://www.sarvam.ai/launch");
  });
});

describe("Item normalization and India-first region ranking", () => {
  it("normalizes raw HTML, preserves original non-English title, and detects Tier 1 India hubs", () => {
    const now = new Date("2026-12-13T10:00:00.000Z");
    const item = normalizeRawItem(
      {
        title: "<b>ಬೆಂಗಳೂರಿನಲ್ಲಿ AI ಸ್ಟಾರ್ಟ್‌ಅಪ್</b> — Bengaluru DeepTech Launch",
        url: "https://inc42.com/buzz/demo-launch/?utm_campaign=daily",
        publishedAt: "2026-12-13T08:00:00.000Z",
        rawText: "<p>Karnataka startup scheme supports Hyderabad &amp; Bengaluru AI builders.</p>",
        imageUrl: "https://inc42.com/img/demo.png",
      },
      {
        name: "Inc42",
        type: "rss",
        country: "IN",
        language: "kn",
        tier: 1,
        authority: 85,
        regionTags: ["india"],
      },
      now
    );

    assert.ok(item.title.includes("ಬೆಂಗಳೂರಿನಲ್ಲಿ AI ಸ್ಟಾರ್ಟ್‌ಅಪ್"));
    assert.equal(item.canonicalUrl, "https://inc42.com/buzz/demo-launch");
    assert.equal(item.tier, 1);
    for (const tag of ["india", "karnataka", "bengaluru", "hyderabad"]) {
      assert.ok(item.regionTags.includes(tag), `Expected region tag ${tag}`);
    }
    assert.equal(item.rawText, "Karnataka startup scheme supports Hyderabad & Bengaluru AI builders.");
  });

  it("classifies Tier 1 (India), Tier 2 (Asia), and Tier 3 (Global) and boosts Tier 1 in For India mode", () => {
    assert.equal(classifyTier("IN"), 1);
    assert.equal(classifyTier("CN"), 2);
    assert.equal(classifyTier("SG"), 2);
    assert.equal(classifyTier("AE"), 2);
    assert.equal(classifyTier("US"), 3);

    const now = new Date();
    const publishedAt = new Date(now.getTime() - 3_600_000);
    const indiaScore = computeRankingScore({
      relevanceScore: 7,
      tier: 1,
      indiaRelevance: 3,
      publishedAt,
      mode: "india",
      now,
    });
    const globalScore = computeRankingScore({
      relevanceScore: 7,
      tier: 3,
      indiaRelevance: 0,
      publishedAt,
      mode: "india",
      now,
    });
    assert.ok(indiaScore > globalScore);

    const equalInGlobalModeA = computeRankingScore({
      relevanceScore: 7,
      tier: 1,
      indiaRelevance: 3,
      publishedAt,
      mode: "global",
      now,
    });
    const equalInGlobalModeB = computeRankingScore({
      relevanceScore: 7,
      tier: 3,
      indiaRelevance: 0,
      publishedAt,
      mode: "global",
      now,
    });
    assert.equal(equalInGlobalModeA, equalInGlobalModeB);
  });
});
