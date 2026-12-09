import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fmtDur,
  fmtScoreLine,
  screeningStatusLabel,
  sectionChips,
  sortApplications,
  voidReasonShort,
} from "../src/lib/admin-screening.ts";

test("fmtDur and fmtScoreLine never invent scores", () => {
  assert.equal(fmtDur(1513), "25m 13s");
  assert.equal(fmtDur(null), "");
  assert.equal(fmtScoreLine({ pct: 66.67, score: 22, maxScore: 33 }), "66.67% · 22/33");
  assert.equal(fmtScoreLine({ pct: null, score: null, maxScore: null }), "");
});

test("screeningStatusLabel covers bands", () => {
  assert.equal(screeningStatusLabel(undefined, false), "results not linked yet");
  assert.equal(screeningStatusLabel(undefined, true), "not taken");
  assert.equal(screeningStatusLabel({ status: "in_progress", pct: null, score: null, maxScore: null, passed: false, startedAt: null, finishedAt: null, voidReason: null, timeTakenS: null }, true), "in progress");
  assert.equal(screeningStatusLabel({ status: "submitted", pct: 80, score: 80, maxScore: 100, passed: true, startedAt: null, finishedAt: null, voidReason: null, timeTakenS: null }, true), "passed");
  assert.equal(screeningStatusLabel({ status: "submitted", pct: 50, score: 50, maxScore: 100, passed: false, startedAt: null, finishedAt: null, voidReason: null, timeTakenS: null }, true), "failed");
  assert.equal(screeningStatusLabel({ status: "voided", pct: 95, score: 95, maxScore: 100, passed: false, startedAt: null, finishedAt: null, voidReason: "window_blur", timeTakenS: null }, true), "voided (window blur)");
  assert.equal(voidReasonShort("window_blur"), "window blur");
});

test("sectionChips uses first title word", () => {
  const chips = sectionChips({
    status: "submitted", pct: 70, score: 20, maxScore: 28, passed: true,
    startedAt: null, finishedAt: null, voidReason: null, timeTakenS: 100,
    sections: [
      { code: "verify", title: "Verify identity", autoScored: true, late: false, timeUsedS: 10, score: 8, maxScore: 8 },
      { code: "data", title: "Data written", autoScored: false, late: false, timeUsedS: null, score: null, maxScore: 5 },
    ],
  });
  assert.equal(chips, "Verify 8/8");
});

test("sortApplications rank / newest / status", () => {
  const rows = [
    { id: "a", rank: 3, createdAt: "2026-11-18T10:00:00Z", status: "new", emailNorm: "a@example.com" },
    { id: "b", rank: 1, createdAt: "2026-11-17T10:00:00Z", status: "shortlisted", emailNorm: "b@example.com" },
    { id: "c", rank: 2, createdAt: "2026-11-19T10:00:00Z", status: "new", emailNorm: "c@example.com" },
  ];
  assert.deepEqual(sortApplications(rows, "rank").map((r) => r.id), ["b", "c", "a"]);
  assert.deepEqual(sortApplications(rows, "newest").map((r) => r.id), ["c", "a", "b"]);
  // Both a and c are "new"; tie-break by rank → c (2) then a (3), then shortlisted b.
  assert.deepEqual(sortApplications(rows, "status").map((r) => r.id), ["c", "a", "b"]);
});
