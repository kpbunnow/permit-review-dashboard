// Keep the timer outside Playwright. It must still fire if the worker's
// event loop blocks or the browser hangs during startup or teardown.
"use strict";
const {spawn, execFile} = require("node:child_process");
const {createInterface} = require("node:readline");
const {performance} = require("node:perf_hooks");

function stopTree(child) {
  if (process.platform === "win32") {
    execFile("taskkill.exe", ["/pid", String(child.pid), "/t", "/f"], {timeout:10000}, err => {
      if (err) child.kill();
    });
  } else {
    try { process.kill(-child.pid, "SIGKILL"); }
    catch (err) { if (err.code !== "ESRCH") child.kill(); }
  }
}

function runWorker(node, args, {label, log = console.log, limit = 180000, pulse = 30000}) {
  return new Promise((resolve, reject) => {
    const child = spawn(node, args, {
      detached: process.platform !== "win32", windowsHide:true,
      env:{...process.env, DASHBOARD_SMOKE_CHILD:"1"},
      stdio:["ignore", "pipe", "inherit"]
    });
    const lines = createInterface({input:child.stdout, crlfDelay:Infinity});
    const areas = [];
    let phase = "startup", last = "", started = performance.now(), alarm, failure;
    const progress = () => label + " " + phase + " (" + Math.round(performance.now()-started) + " ms)";
    function cancel(signal) {
      failure = failure || new Error(label + " cancelled by " + signal);
      stopTree(child);
    }
    // Unix workers have their own process group, so propagate cancellation.
    const interrupt = () => cancel("SIGINT"), terminate = () => cancel("SIGTERM");
    process.once("SIGINT", interrupt);
    process.once("SIGTERM", terminate);
    function arm(next) {
      clearTimeout(alarm);
      phase = next;
      started = performance.now();
      alarm = setTimeout(() => {
        failure = new Error("Browser worker timed out: " + progress());
        log(failure.message);
        stopTree(child);
      }, limit);
    }
    arm(phase);
    const heartbeat = setInterval(() => log("WAIT " + progress()), pulse);
    lines.on("line", line => {
      if (failure) return;
      if (line.startsWith("START ")) last = line;
      if (/^(START |BEGIN |END )/.test(line)) arm(line);
      if (line === "CLOSING") arm("cleanup after " + (last || phase));
      if (line.startsWith("AREA ")) areas.push(line);
      // Keep PASS and AREA lines intact for existing evidence tools.
      log(/^(START |BEGIN |END |CLOSING$)/.test(line) ? label + " " + line : line);
    });
    child.once("error", err => { failure = failure || err; });
    child.once("close", (code, signal) => {
      clearTimeout(alarm);
      clearInterval(heartbeat);
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
      if (failure) reject(failure);
      else if (code !== 0) reject(new Error("Worker exited " + (signal || code) + ": " + progress()));
      else resolve({stdout:areas.join("\n"), streamed:true});
    });
  });
}
module.exports = {runWorker};
