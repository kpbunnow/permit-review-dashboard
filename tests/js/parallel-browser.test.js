// No Playwright install needed. Exercise the Edge coordinator with fake children.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {parallel, AREAS} = require("../../tools/browser_smoke.cjs");

function report(areas) {
  return {stdout: areas.map(a => "AREA " + a + " 1 passed in 10 ms\n").join("")};
}

test("both workers start before either finishes and cover every area exactly once", async () => {
  const groups = [];
  const finished = parallel(async (node, [script, ...areas]) => {
    assert.equal(node, process.execPath);
    assert.equal(script, require.resolve("../../tools/browser_smoke.cjs"));
    groups.push(areas);
    return report(areas);
  }, () => {});
  assert.equal(groups.length, 2);
  await finished;
  assert.deepEqual(groups.flat().sort(), [...AREAS].sort());
});

test("either failed worker fails the job even when its sibling succeeds", async () => {
  for (const index of [0, 1]) {
    let called = 0;
    await assert.rejects(parallel(async (_, [, ...areas]) => {
      if (called++ === index) throw new Error("synthetic exit");
      return report(areas);
    }, () => {}), err => err.errors.length === 1 && err.errors[0].message === "synthetic exit");
    assert.equal(called, 2);
  }
});

test("a clean exit cannot hide skipped, duplicated or empty areas", async () => {
  for (const mutate of [a => a.slice(1), a => a.concat(a[0]), () => []]) {
    await assert.rejects(parallel(async (_, [, ...areas]) => report(mutate(areas)), () => {}),
      err => err.errors.length === 2 && err.errors.every(e => e.message.includes("Incomplete browser coverage")));
  }
});
