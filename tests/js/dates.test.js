// Day-counting across daylight-saving changes and times of day.
//
// This file pins the process time zone to US Central (City of Madison) so the
// DST cases run the same on every machine, including CI runners set to UTC.
// node --test runs each test file in its own process, so this cannot leak
// into other test files.
//
//   node --test tests/js/dates.test.js

"use strict";

process.env.TZ = "America/Chicago";

const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./harness");

const D = load();

// Local date (and optional hour) for readable cases.
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

test("the pinned time zone really observes DST (guards this file's premise)", () => {
  // Spring forward: 2026-03-08 has 23 hours. Fall back: 2026-11-01 has 25.
  assert.equal((at(2026, 3, 9) - at(2026, 3, 8)) / 3600000, 23);
  assert.equal((at(2026, 11, 2) - at(2026, 11, 1)) / 3600000, 25);
});

test("calendar days are whole days across both DST changes", () => {
  assert.equal(D.calendarDaysBetween(at(2026, 3, 2), at(2026, 3, 9)), 7);    // spring forward
  assert.equal(D.calendarDaysBetween(at(2026, 10, 26), at(2026, 11, 2)), 7); // fall back
  assert.equal(D.calendarDaysBetween(at(2026, 3, 9), at(2026, 3, 2)), -7);
});

test("calendar-day mode (COUNT_BUSINESS_DAYS off) is exact across DST", () => {
  D.CONFIG.COUNT_BUSINESS_DAYS = false;
  try {
    assert.equal(D.daysBetween(at(2026, 3, 2), at(2026, 3, 9)), 7);          // was 6 with floor()
    assert.equal(D.daysBetween(at(2026, 10, 26), at(2026, 11, 2)), 7);
    assert.equal(D.daysBetween(at(2026, 3, 9), at(2026, 3, 2)), 0);          // future: never negative
  } finally {
    D.CONFIG.COUNT_BUSINESS_DAYS = true;
  }
});

test("business days across DST: Mon -> next Mon is 5", () => {
  assert.equal(D.daysBetween(at(2026, 3, 2), at(2026, 3, 9)), 5);
  assert.equal(D.daysBetween(at(2026, 10, 26), at(2026, 11, 2)), 5);
});

test("time of day never changes the count (a 3pm 'today' is the same day as midnight)", () => {
  const mon = at(2026, 3, 2);
  for (const h of [0, 1, 9, 11, 12, 13, 17, 23]) {
    assert.equal(D.daysBetween(mon, at(2026, 3, 3, h, 30)), 1, "Tue " + h + ":30");
    assert.equal(D.daysBetween(mon, at(2026, 3, 6, h, 30)), 4, "Fri " + h + ":30");
    assert.equal(D.daysBetween(mon, at(2026, 3, 9, h, 30)), 5, "next Mon " + h + ":30");
  }
  // Time of day on the permit's own date is ignored too.
  assert.equal(D.daysBetween(at(2026, 3, 2, 16, 45), at(2026, 3, 3, 8)), 1);
});

test("weekends contribute nothing, whatever the time of day", () => {
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 7, 15)), 0);   // Fri -> Sat afternoon
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 8, 23)), 0);   // Fri -> Sun night
  assert.equal(D.daysBetween(at(2026, 3, 6), at(2026, 3, 9, 13)), 1);   // Fri -> Mon afternoon
});

test("same day and future dates are 0", () => {
  assert.equal(D.daysBetween(at(2026, 3, 4, 9), at(2026, 3, 4, 17)), 0);
  assert.equal(D.daysBetween(at(2026, 3, 5), at(2026, 3, 4)), 0);
  assert.equal(D.daysBetween(null, at(2026, 3, 4)), null);
});

test("holidays still come off, including one on the final day", () => {
  // Thanksgiving 2026 is Thu Nov 26; Ho-Chunk Day Fri Nov 27 is also closed.
  assert.equal(D.daysBetween(at(2026, 11, 23), at(2026, 11, 26, 15)), 2);  // Tue, Wed (Thu closed)
  assert.equal(D.daysBetween(at(2026, 11, 23), at(2026, 11, 30, 15)), 3);  // Tue, Wed, Mon
});
