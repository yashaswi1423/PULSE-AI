import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeFetchSince,
  DEFAULT_DISPLAY_TIMEZONE,
  formatInTimezone,
  nowUtc,
  toUtcDate,
  utcDateKey,
} from "./date.js";

describe("UTC system-clock, 30-day backfill, and Asia/Kolkata timezone logic", () => {
  it("derives nowUtc from the live system clock rather than a hardcoded date", () => {
    const before = Date.now();
    const current = nowUtc().getTime();
    const after = Date.now();
    assert.ok(current >= before && current <= after);
  });

  it("backfills exactly 30 days on first run when lastSuccessAt is null", () => {
    const refNow = new Date("2026-12-13T12:00:00.000Z");
    const since = computeFetchSince(null, 30, 5, refNow);
    const diffDays = (refNow.getTime() - since.getTime()) / 86_400_000;
    assert.equal(diffDays, 30);
  });

  it("fetches incrementally after lastSuccessAt with 5-minute overlap window", () => {
    const refNow = new Date("2026-12-13T12:00:00.000Z");
    const lastSuccess = new Date("2026-12-13T11:30:00.000Z");
    const since = computeFetchSince(lastSuccess, 30, 5, refNow);
    assert.equal(since.toISOString(), "2026-12-13T11:25:00.000Z");
  });

  it("clamps far-future feed dates to fallbackNow and formats UTC in Asia/Kolkata", () => {
    const refNow = new Date("2026-12-13T12:00:00.000Z");
    const clamped = toUtcDate("2099-01-01T00:00:00.000Z", refNow);
    assert.equal(clamped.toISOString(), refNow.toISOString());

    assert.equal(utcDateKey(refNow), "2026-12-13");
    const formattedIst = formatInTimezone(refNow, DEFAULT_DISPLAY_TIMEZONE);
    assert.ok(formattedIst.includes("5:30"), `Expected IST 5:30 in "${formattedIst}"`);
  });
});
