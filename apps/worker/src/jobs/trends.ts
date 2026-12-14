import type { Db } from "mongodb";
import { nowUtc, startOfUtcWeek, type StoryDocument } from "@pulseai/shared";

export interface TrendSnapshot {
  weekStartUtc: Date;
  computedAt: Date;
  mostMentionedEntities: Array<{ name: string; count: number; officialUrl: string | null }>;
  indiaTopEntities: Array<{ name: string; count: number; officialUrl: string | null }>;
  risingTopics: Array<{ tag: string; currentCount: number; previousCount: number; growthPct: number }>;
}

export async function computeWeeklyTrends(db: Db, referenceNow: Date = nowUtc()): Promise<TrendSnapshot> {
  const weekStartUtc = startOfUtcWeek(referenceNow);
  const sevenDaysAgo = new Date(referenceNow.getTime() - 7 * 86_400_000);
  const fourteenDaysAgo = new Date(referenceNow.getTime() - 14 * 86_400_000);

  const itemsCol = db.collection<StoryDocument>("items");
  const [currentItems, previousItems] = await Promise.all([
    itemsCol.find({ publishedAt: { $gte: sevenDaysAgo } }).toArray(),
    itemsCol.find({ publishedAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo } }).toArray(),
  ]);

  const entityCounts = new Map<string, { name: string; count: number; officialUrl: string | null }>();
  const indiaEntityCounts = new Map<string, { name: string; count: number; officialUrl: string | null }>();
  const currentTagCounts = new Map<string, number>();
  const prevTagCounts = new Map<string, number>();

  for (const item of currentItems) {
    for (const entity of item.entities ?? []) {
      const key = entity.name.toLowerCase();
      const prev = entityCounts.get(key) ?? { name: entity.name, count: 0, officialUrl: entity.officialUrl ?? null };
      prev.count += 1;
      prev.officialUrl = prev.officialUrl ?? entity.officialUrl ?? null;
      entityCounts.set(key, prev);

      if (item.tier === 1 || item.indiaRelevance >= 2) {
        const ip = indiaEntityCounts.get(key) ?? { name: entity.name, count: 0, officialUrl: entity.officialUrl ?? null };
        ip.count += 1;
        indiaEntityCounts.set(key, ip);
      }
    }

    for (const tag of item.tags ?? []) {
      const t = tag.toLowerCase();
      currentTagCounts.set(t, (currentTagCounts.get(t) ?? 0) + 1);
    }
  }

  for (const item of previousItems) {
    for (const tag of item.tags ?? []) {
      const t = tag.toLowerCase();
      prevTagCounts.set(t, (prevTagCounts.get(t) ?? 0) + 1);
    }
  }

  const mostMentionedEntities = Array.from(entityCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 15);

  const indiaTopEntities = Array.from(indiaEntityCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const risingTopics = Array.from(currentTagCounts.entries())
    .filter(([, count]) => count >= 2)
    .map(([tag, currentCount]) => {
      const previousCount = prevTagCounts.get(tag) ?? 0;
      const growthPct =
        previousCount === 0
          ? currentCount * 100
          : Math.round(((currentCount - previousCount) / previousCount) * 100);
      return { tag, currentCount, previousCount, growthPct };
    })
    .sort((a, b) => b.growthPct - a.growthPct || b.currentCount - a.currentCount)
    .slice(0, 12);

  const snapshot: TrendSnapshot = {
    weekStartUtc,
    computedAt: referenceNow,
    mostMentionedEntities,
    indiaTopEntities,
    risingTopics,
  };

  await db.collection<TrendSnapshot>("trends").updateOne(
    { weekStartUtc },
    { $set: snapshot },
    { upsert: true }
  );

  return snapshot;
}
