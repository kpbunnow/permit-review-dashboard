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

const {runWorker} = require("../../tools/browser_worker.cjs");

test("a blocked worker reports its active scenario and elapsed time, then exits", {timeout:15000}, async () => {
  const seen = [];
  const code = `
    console.log("BEGIN screen");
    console.log("AREA screen 1 passed in 10 ms");
    console.log("START work / stalled synthetic scenario", process.pid);
    setImmediate(() => { for (;;) {} });
  `;
  await assert.rejects(runWorker(process.execPath, ["-e", code], {
    label:"worker-2", log:line=>seen.push(line), limit:2000, pulse:200
  }), /timed out: worker-2 START work \/ stalled synthetic scenario \d+ \(\d+ ms\)/);
  assert.ok(seen.includes("AREA screen 1 passed in 10 ms"));
  assert.ok(seen.some(line=>line.startsWith("WAIT worker-2 START work /")));
  const pid = Number(seen.find(line=>line.startsWith("worker-2 START")).split(" ").pop());
  assert.throws(()=>process.kill(pid, 0), {code:"ESRCH"});
});

test("the supervisor preserves evidence, streams live and reports a crash during cleanup", async () => {
  const lines = [];
  const run = code=>runWorker(process.execPath, ["-e",code], {
    label:"worker-1", log:line=>lines.push(line)
  });
  const result = await run('console.log("PASS sample"); console.log("AREA work 1 passed in 4 ms")');
  assert.deepEqual(lines, ["PASS sample", "AREA work 1 passed in 4 ms"]);
  assert.equal(result.stdout,lines[1]);
  await assert.rejects(run('console.log("START work / sample"); console.log("CLOSING"); process.exitCode=2'),
    /exited 2: worker-1 cleanup after START work \/ sample/);
});
