import type { Db } from "mongodb";
import {
  classifyTier,
  computeTitleSimilarity,
  extractCandidateOfficialUrls,
  normalizeRawItem,
  nowUtc,
  selectPrimarySource,
  slugify,
  tokenizeTitle,
  type EntityConfig,
  type EntityDocument,
  type ExtractedEntity,
  type NormalizedItem,
  type RawFetchedItem,
  type SourceConfig,
  type StoryDocument,
  type StorySourceLink,
  type WatchlistDocument,
} from "@pulseai/shared";
import { env } from "../env.js";
import { logger } from "../logger.js";
import { enrichNormalizedItem } from "./enrich.js";
import { dispatchBreakingAlert, sendTelegramMessage } from "../notifiers/index.js";

export interface IngestStats {
  fetched: number;
  cachedSkipped: number;
  mergedDuplicates: number;
  published: number;
  droppedAudit: number;
  errors: number;
}

export async function syncTrackedEntitiesFromConfig(
  db: Db,
  trackedEntities: EntityConfig[]
): Promise<void> {
  const col = db.collection<EntityDocument>("entities");
  const now = nowUtc();
  for (const entity of trackedEntities) {
    await col.updateOne(
      { slug: entity.slug },
      {
        $set: {
          name: entity.name,
          aliases: entity.aliases,
          type: entity.type,
          country: entity.country,
          tier: entity.tier,
          officialUrl: entity.officialUrl ?? null,
          githubUrl: entity.githubUrl ?? null,
          docsUrl: entity.docsUrl ?? null,
          status: "tracked",
          updatedAt: now,
        },
        $setOnInsert: {
          slug: entity.slug,
          mentionCount: 0,
          lastSeenAt: now,
          sampleItemIds: [],
          mergedIntoSlug: null,
          createdAt: now,
        },
      },
      { upsert: true }
    );
  }
}

async function upsertExtractedEntities(
  db: Db,
  extracted: ExtractedEntity[],
  storyId: string,
  country: string,
  tier: 1 | 2 | 3,
  trackedEntities: EntityConfig[]
): Promise<void> {
  if (extracted.length === 0) return;
  const col = db.collection<EntityDocument>("entities");
  const now = nowUtc();

  // Build quick alias lookup from tracked entities
  const aliasToSlug = new Map<string, string>();
  for (const e of trackedEntities) {
    aliasToSlug.set(e.slug, e.slug);
    aliasToSlug.set(e.name.toLowerCase(), e.slug);
    for (const alias of e.aliases) {
      aliasToSlug.set(alias.toLowerCase(), e.slug);
    }
  }

  for (const itemEntity of extracted) {
    const rawSlug = slugify(itemEntity.name);
    if (!rawSlug) continue;
    const matchedSlug = aliasToSlug.get(itemEntity.name.toLowerCase()) ?? aliasToSlug.get(rawSlug);
    const slug = matchedSlug ?? rawSlug;

    const existing = await col.findOne({ slug });
    if (existing) {
      const nextSamples = Array.from(new Set([storyId, ...(existing.sampleItemIds ?? [])])).slice(0, 5);
      await col.updateOne(
        { slug },
        {
          $inc: { mentionCount: 1 },
          $set: {
            lastSeenAt: now,
            sampleItemIds: nextSamples,
            officialUrl: existing.officialUrl ?? itemEntity.officialUrl ?? null,
            githubUrl: existing.githubUrl ?? itemEntity.githubUrl ?? null,
            docsUrl: existing.docsUrl ?? itemEntity.docsUrl ?? null,
            updatedAt: now,
          },
        }
      );
    } else {
      // Dynamic entity discovery: new entity added to "discovered" list for operator review
      await col.insertOne({
        slug,
        name: itemEntity.name,
        aliases: [],
        type: itemEntity.type,
        country,
        tier,
        officialUrl: itemEntity.officialUrl ?? null,
        githubUrl: itemEntity.githubUrl ?? null,
        docsUrl: itemEntity.docsUrl ?? null,
        status: "discovered",
        mentionCount: 1,
        lastSeenAt: now,
        sampleItemIds: [storyId],
        mergedIntoSlug: null,
        createdAt: now,
        updatedAt: now,
      });
    }
  }
}

async function findSimilarRecentStory(
  db: Db,
  item: NormalizedItem
): Promise<StoryDocument | null> {
  const itemsCol = db.collection<StoryDocument>("items");

  // 1. Exact canonicalUrl match
  const exact = await itemsCol.findOne({ canonicalUrl: item.canonicalUrl });
  if (exact) return exact;

  // 2. Title similarity against recent 72h items sharing at least one meaningful token
  const tokens = tokenizeTitle(item.title);
  if (tokens.length === 0) return null;

  const cutoff = new Date(item.publishedAt.getTime() - 72 * 3_600_000);
  const candidates = await itemsCol
    .find({
      publishedAt: { $gte: cutoff },
      titleTokens: { $in: tokens.slice(0, 8) },
    })
    .sort({ publishedAt: -1 })
    .limit(40)
    .toArray();

  let bestMatch: StoryDocument | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = computeTitleSimilarity(item.title, candidate.title);
    if (score >= env.DEDUPE_SIMILARITY_THRESHOLD && score > bestScore) {
      bestScore = score;
      bestMatch = candidate;
    }
  }

  return bestMatch;
}

async function mergeIntoExistingStory(
  db: Db,
  existing: StoryDocument,
  incoming: NormalizedItem
): Promise<void> {
  const newSourceLink: StorySourceLink = {
    name: incoming.sourceName,
    type: incoming.sourceType,
    url: incoming.url,
    canonicalUrl: incoming.canonicalUrl,
    authority: incoming.sourceAuthority,
    publishedAt: incoming.publishedAt,
    fetchedAt: incoming.fetchedAt,
  };

  const mergedSources = [...existing.sources];
  if (!mergedSources.some((s) => s.canonicalUrl === newSourceLink.canonicalUrl)) {
    mergedSources.push(newSourceLink);
  }

  const primary = selectPrimarySource(mergedSources);
  const extractedUrls = extractCandidateOfficialUrls(incoming.rawText, incoming.url);

  await db.collection<StoryDocument>("items").updateOne(
    { id: existing.id },
    {
      $set: {
        url: primary.url,
        canonicalUrl: primary.canonicalUrl,
        sourceName: primary.name,
        sourceType: primary.type,
        sources: mergedSources,
        publishedAt:
          incoming.publishedAt.getTime() < existing.publishedAt.getTime()
            ? incoming.publishedAt
            : existing.publishedAt,
        officialLinks: {
          officialUrl: existing.officialLinks.officialUrl ?? extractedUrls.officialUrl,
          githubUrl: existing.officialLinks.githubUrl ?? extractedUrls.githubUrl,
          docsUrl: existing.officialLinks.docsUrl ?? extractedUrls.docsUrl,
        },
        updatedAt: nowUtc(),
      },
    }
  );
}

export async function ingestRawItems(
  db: Db,
  rawItems: RawFetchedItem[],
  source: Pick<
    SourceConfig,
    "name" | "type" | "country" | "language" | "tier" | "authority" | "regionTags" | "sectionHint"
  >,
  trackedEntities: EntityConfig[]
): Promise<IngestStats> {
  const stats: IngestStats = {
    fetched: rawItems.length,
    cachedSkipped: 0,
    mergedDuplicates: 0,
    published: 0,
    droppedAudit: 0,
    errors: 0,
  };

  const urlCache = db.collection<{
    urlHash: string;
    canonicalUrl: string;
    firstSeenAt: Date;
    status: "published" | "dropped" | "merged" | "error";
    storyId?: string;
  }>("url_cache");

  const watchlistRules = await db.collection<WatchlistDocument>("watchlist").find({}).toArray();

  for (const raw of rawItems) {
    try {
      const normalized = normalizeRawItem(raw, source);

      // 1. URL hash cache: never process the exact same URL twice
      const cached = await urlCache.findOne({ urlHash: normalized.urlHash });
      if (cached) {
        stats.cachedSkipped += 1;
        continue;
      }

      // 2. Canonical URL & title similarity deduplication
      const existing = await findSimilarRecentStory(db, normalized);
      if (existing) {
        await mergeIntoExistingStory(db, existing, normalized);
        await urlCache.updateOne(
          { urlHash: normalized.urlHash },
          {
            $setOnInsert: {
              urlHash: normalized.urlHash,
              canonicalUrl: normalized.canonicalUrl,
              firstSeenAt: nowUtc(),
              status: "merged",
              storyId: existing.id,
            },
          },
          { upsert: true }
        );
        stats.mergedDuplicates += 1;
        continue;
      }

      // 3. LLM enrichment (Anthropic CHEAP_MODEL + zod validation + budget guardrail)
      const enriched = await enrichNormalizedItem(db, normalized, trackedEntities);
      if (!enriched.result) {
        await db.collection("audit_items").insertOne({
          urlHash: normalized.urlHash,
          title: normalized.title,
          url: normalized.url,
          sourceName: normalized.sourceName,
          relevanceScore: null,
          dropReason: enriched.error ?? enriched.mode,
          createdAt: nowUtc(),
        });
        stats.errors += 1;
        continue;
      }

      const data = enriched.result;

      // 4. Relevance threshold filter -> audit table
      if (data.relevanceScore < env.MIN_RELEVANCE_SCORE) {
        await db.collection("audit_items").insertOne({
          urlHash: normalized.urlHash,
          title: normalized.title,
          url: normalized.url,
          sourceName: normalized.sourceName,
          relevanceScore: data.relevanceScore,
          dropReason: `Below MIN_RELEVANCE_SCORE (${env.MIN_RELEVANCE_SCORE})`,
          enrichmentPayload: data,
          createdAt: nowUtc(),
        });
        await urlCache.updateOne(
          { urlHash: normalized.urlHash },
          {
            $setOnInsert: {
              urlHash: normalized.urlHash,
              canonicalUrl: normalized.canonicalUrl,
              firstSeenAt: nowUtc(),
              status: "dropped",
            },
          },
          { upsert: true }
        );
        stats.droppedAudit += 1;
        continue;
      }

      // 5. Merge official links from extracted entities + text URLs + config entities
      const textLinks = extractCandidateOfficialUrls(normalized.rawText, normalized.url);
      const firstEntityWithOfficial = data.entities.find((e) => e.officialUrl);
      const firstEntityWithGithub = data.entities.find((e) => e.githubUrl);
      const firstEntityWithDocs = data.entities.find((e) => e.docsUrl);

      const finalCountry = data.country.toUpperCase();
      const finalTier =
        data.indiaRelevance >= 2 || normalized.regionTags.includes("india")
          ? 1
          : classifyTier(finalCountry);

      // Match against user's Custom Keyword Watchlist
      const watchHaystack = `${normalized.title} ${data.summary} ${data.tags.join(" ")} ${data.entities.map((e) => e.name).join(" ")}`.toLowerCase();
      const matchedWatchlist = watchlistRules
        .filter((rule) => {
          if (rule.section && rule.section !== data.section) return false;
          return watchHaystack.includes(rule.keyword.toLowerCase());
        })
        .map((rule) => rule.keyword);

      const now = nowUtc();
      const story: StoryDocument = {
        id: normalized.id,
        title: normalized.title, // Original title preserved even for non-English items
        url: normalized.url,
        canonicalUrl: normalized.canonicalUrl,
        urlHash: normalized.urlHash,
        sourceName: normalized.sourceName,
        sourceType: normalized.sourceType,
        sources: [
          {
            name: normalized.sourceName,
            type: normalized.sourceType,
            url: normalized.url,
            canonicalUrl: normalized.canonicalUrl,
            authority: normalized.sourceAuthority,
            publishedAt: normalized.publishedAt,
            fetchedAt: normalized.fetchedAt,
          },
        ],
        publishedAt: normalized.publishedAt,
        fetchedAt: normalized.fetchedAt,
        language: data.language.toLowerCase(),
        country: finalCountry,
        regionTags: normalized.regionTags,
        tier: finalTier,
        rawText: normalized.rawText.slice(0, 4000),
        imageUrl: normalized.imageUrl,
        section: data.section,
        category: data.category,
        relevanceScore: data.relevanceScore,
        indiaRelevance: data.indiaRelevance,
        summary: data.summary,
        tags: Array.from(new Set(data.tags.map((t) => t.toLowerCase()))),
        entities: data.entities,
        officialLinks: {
          officialUrl: firstEntityWithOfficial?.officialUrl ?? textLinks.officialUrl,
          githubUrl: firstEntityWithGithub?.githubUrl ?? textLinks.githubUrl,
          docsUrl: firstEntityWithDocs?.docsUrl ?? textLinks.docsUrl,
        },
        pricingSummary: data.pricingSummary ?? null,
        eventInfo: data.eventInfo ?? null,
        matchedWatchlist,
        isAiStartup: data.isAiStartup,
        isBreaking: data.isBreaking,
        breakingAlertSentAt: null,
        confidence: data.confidence,
        titleTokens: tokenizeTitle(normalized.title),
        createdAt: now,
        updatedAt: now,
      };

      await db.collection<StoryDocument>("items").insertOne(story);
      await urlCache.updateOne(
        { urlHash: normalized.urlHash },
        {
          $setOnInsert: {
            urlHash: normalized.urlHash,
            canonicalUrl: normalized.canonicalUrl,
            firstSeenAt: now,
            status: "published",
            storyId: story.id,
          },
        },
        { upsert: true }
      );

      // 6. Track & discover entities dynamically
      await upsertExtractedEntities(db, story.entities, story.id, story.country, story.tier, trackedEntities);

      // 7. Instant idempotent Breaking Alert & Watchlist Alert
      if (story.isBreaking && story.relevanceScore >= env.BREAKING_MIN_SCORE) {
        const claimed = await db.collection<StoryDocument>("items").findOneAndUpdate(
          { id: story.id, breakingAlertSentAt: null },
          { $set: { breakingAlertSentAt: nowUtc() } }
        );
        if (claimed) {
          await dispatchBreakingAlert(story).catch((err) =>
            logger.error({ err, storyId: story.id }, "Failed to dispatch breaking alert")
          );
        }
      } else if (matchedWatchlist.length > 0) {
        void sendTelegramMessage(
          `🎯 <b>Watchlist Match (${matchedWatchlist.join(", ")})</b>\n<b>${story.title}</b>\n${story.summary}\n<a href="${story.url}">Read Source</a>`
        ).catch(() => undefined);
      }

      stats.published += 1;
    } catch (err) {
      stats.errors += 1;
      logger.warn({ err: err instanceof Error ? err.message : String(err), url: raw.url }, "Failed ingesting item");
    }
  }

  return stats;
}

/**
 * Processes pending manually submitted links (e.g., X/Instagram/LinkedIn or web links)
 * without scraping forbidden platforms.
 */
export async function processPendingSubmissions(
  db: Db,
  trackedEntities: EntityConfig[]
): Promise<number> {
  const col = db.collection<{
    _id: unknown;
    url: string;
    canonicalUrl: string;
    title?: string;
    note?: string;
    sectionHint?: "ai" | "startups";
    status: "pending" | "processed" | "rejected";
    submittedAt: Date;
  }>("submissions");

  const pending = await col.find({ status: "pending" }).limit(20).toArray();
  let processed = 0;

  for (const sub of pending) {
    const raw: RawFetchedItem = {
      title: sub.title || `Curated Link: ${new URL(sub.url).hostname}`,
      url: sub.url,
      publishedAt: sub.submittedAt,
      rawText: sub.note || `Manually curated submission from ${sub.url}`,
    };

    await ingestRawItems(
      db,
      [raw],
      {
        name: "Curated Submission",
        type: "manual",
        country: "GLOBAL",
        language: "en",
        tier: 3,
        authority: 75,
        regionTags: [],
        sectionHint: sub.sectionHint,
      },
      trackedEntities
    );

    await col.updateOne({ _id: sub._id }, { $set: { status: "processed" } });
    processed += 1;
  }

  return processed;
}
