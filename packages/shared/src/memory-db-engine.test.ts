import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createMemoryCollectionDb,
  reviveDates,
  type CollectionBackingStore,
  type Row,
} from "./memory-db-engine.js";

function makeInMemoryDb() {
  const collections: Record<string, Row[]> = {};
  let saves = 0;
  const store: CollectionBackingStore = {
    mode: "test-memory",
    getCollection(name: string) {
      if (!collections[name]) collections[name] = [];
      return collections[name];
    },
    save() {
      saves += 1;
    },
  };
  return { db: createMemoryCollectionDb(store), getSaves: () => saves };
}

describe("Memory DB engine (Mongo-compatible layer for Vercel Blob & local DB)", () => {
  it("revives known ISO date fields recursively", () => {
    const revived = reviveDates({
      id: "1",
      publishedAt: "2026-12-30T10:00:00.000Z",
      nested: [{ fetchedAt: "2026-12-30T11:00:00.000Z" }],
      title: "Not a date",
    }) as { publishedAt: unknown; nested: Array<{ fetchedAt: unknown }>; title: string };

    assert.ok(revived.publishedAt instanceof Date);
    assert.ok(revived.nested[0].fetchedAt instanceof Date);
    assert.equal(revived.title, "Not a date");
  });

  it("supports insert, nested dot-path & regex queries, operators, sort, skip, limit, and delete", async () => {
    const { db, getSaves } = makeInMemoryDb();
    const col = db.collection("items");

    await col.insertOne({
      id: "a",
      section: "ai",
      relevanceScore: 9,
      publishedAt: new Date("2026-12-28T00:00:00Z"),
      entities: [{ name: "Sarvam AI" }],
      tags: ["indic-llm", "bengaluru"],
    });
    await col.insertOne({
      id: "b",
      section: "startups",
      relevanceScore: 6,
      publishedAt: new Date("2026-12-29T00:00:00Z"),
      entities: [{ name: "Dozee" }],
      tags: ["healthcare-ai"],
    });
    await col.insertOne({
      id: "c",
      section: "ai",
      relevanceScore: 8,
      publishedAt: new Date("2026-12-30T00:00:00Z"),
      entities: [{ name: "Bolna AI" }],
      tags: ["voice-ai"],
    });

    assert.equal(await col.countDocuments({ section: "ai" }), 2);

    const nestedHit = await col.findOne({ "entities.name": /sarvam/i });
    assert.equal(nestedHit?.id, "a");

    const ranged = await col
      .find({
        $and: [
          { relevanceScore: { $gte: 7 } },
          { $or: [{ tags: { $in: ["voice-ai"] } }, { "entities.name": "Sarvam AI" }] },
        ],
      })
      .sort({ publishedAt: -1 })
      .skip(0)
      .limit(1)
      .toArray();
    assert.equal(ranged.length, 1);
    assert.equal(ranged[0].id, "c");

    const del = await col.deleteOne({ id: "b" });
    assert.equal(del.deletedCount, 1);
    assert.equal(await col.countDocuments({}), 2);
    assert.ok(getSaves() >= 4);
  });

  it("supports upsert with $set, $setOnInsert, $inc, $addToSet, and findOneAndUpdate", async () => {
    const { db } = makeInMemoryDb();
    const entities = db.collection("entities");

    await entities.updateOne(
      { slug: "sarvam-ai" },
      {
        $set: { name: "Sarvam AI" },
        $setOnInsert: { status: "tracked", aliases: ["Sarvam"] },
        $inc: { mentionCount: 1 },
      },
      { upsert: true }
    );

    const updated = await entities.findOneAndUpdate(
      { slug: "sarvam-ai" },
      {
        $inc: { mentionCount: 2 },
        $addToSet: { aliases: "SarvamAI" },
      },
      { returnDocument: "after" }
    );

    assert.equal(updated?.mentionCount, 3);
    assert.deepEqual(updated?.aliases, ["Sarvam", "SarvamAI"]);
  });
});
