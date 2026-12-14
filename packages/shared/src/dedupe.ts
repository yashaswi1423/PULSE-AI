import type { StorySourceLink } from "./schemas.js";

const STOP_WORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "for",
  "to",
  "of",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "its",
  "it",
  "this",
  "that",
  "new",
  "how",
  "why",
  "what",
]);

export function tokenizeTitle(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function charTrigrams(input: string): Map<string, number> {
  const clean = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const padded = `  ${clean}  `;
  const counts = new Map<string, number>();
  for (let i = 0; i <= padded.length - 3; i += 1) {
    const tri = padded.slice(i, i + 3);
    counts.set(tri, (counts.get(tri) ?? 0) + 1);
  }
  return counts;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [k, v] of a) {
    normA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Computes a blended title similarity score in [0, 1] using Jaccard token overlap
 * and character trigram cosine similarity (zero external paid embedding APIs).
 */
export function computeTitleSimilarity(titleA: string, titleB: string): number {
  const normA = titleA.trim().toLowerCase();
  const normB = titleB.trim().toLowerCase();
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const jaccard = jaccardSimilarity(tokenizeTitle(normA), tokenizeTitle(normB));
  const trigram = cosineSimilarity(charTrigrams(normA), charTrigrams(normB));
  return Number((0.55 * jaccard + 0.45 * trigram).toFixed(4));
}

/**
 * Keeps the most authoritative source as primary; breaks ties by earliest publishedAt.
 */
export function selectPrimarySource(sources: StorySourceLink[]): StorySourceLink {
  if (sources.length === 0) {
    throw new Error("selectPrimarySource requires at least one source");
  }
  return [...sources].sort((a, b) => {
    if (b.authority !== a.authority) {
      return b.authority - a.authority;
    }
    return a.publishedAt.getTime() - b.publishedAt.getTime();
  })[0];
}
