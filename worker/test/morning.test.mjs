// The morning notification (src/morning.js).
import test from "node:test";
import assert from "node:assert/strict";
import { morningMessage, nextMorningAt, zoned } from "../src/morning.js";

test("the moment in Belgium, winter and summer time", () => {
  assert.equal(zoned("2026-12-16", "07:30"), Date.parse("2026-12-16T06:30:00Z"));
  assert.equal(zoned("2027-07-01", "07:30"), Date.parse("2027-07-01T05:30:00Z"));
  assert.equal(zoned("2027-03-28", "07:30"), Date.parse("2027-03-28T05:30:00Z"), "the day summer time starts");
});

test("once a day at the chosen time", () => {
  const now = Date.parse("2026-12-16T05:00:00Z");
  assert.equal(nextMorningAt({ on: true, time: "07:30" }, now), Date.parse("2026-12-16T06:30:00Z"));
  assert.equal(nextMorningAt({ on: true, time: "07:30", last: "2026-12-16" }, Date.parse("2026-12-16T06:31:00Z")), Date.parse("2026-12-17T06:30:00Z"));
  assert.equal(nextMorningAt({ on: true, time: "07:30" }, Date.parse("2026-12-16T07:00:00Z")), Date.parse("2026-12-17T06:30:00Z"), "more than 15 minutes late: tomorrow");
  assert.equal(nextMorningAt({ on: false }, now), null);
});

test("what it says", () => {
  const t = (title) => ({ title });
  assert.deepEqual(morningMessage([t("Factuur december"), t("Herinnering: schoolrekening")]),
    { title: "Mijn mailtaken", body: "2 taken vandaag: Factuur december, Herinnering: schoolrekening.", url: "/", tag: "morning" });
  assert.equal(morningMessage([t("a"), t("b"), t("c"), t("d"), t("e")]).body, "5 taken vandaag: a, b, c en nog 2.");
  assert.equal(morningMessage([], ["Gmail"]).body, "Gmail: opnieuw aanmelden in de app.");
  assert.equal(morningMessage([]), null);
});
