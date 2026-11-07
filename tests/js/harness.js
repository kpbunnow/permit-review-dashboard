// Loads the inline <script> from Permit_Review_Dashboard.html into a Node
// vm sandbox and exposes its internal (IIFE-scoped) functions for testing.
//
// The shipped HTML is NOT modified. At load time we append one line just
// before the IIFE's closing "})();" that copies the named functions onto a
// sandbox global. document.readyState is "loading" and addEventListener is
// a no-op, so init() never runs and no DOM is needed.
//
// If you rename or remove a function listed in EXPORTS, update the list.
// If the script stops ending in "})();", update TAIL.

"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const HTML_PATH = path.join(__dirname, "..", "..", "Permit_Review_Dashboard.html");
const TAIL = "})();";

const EXPORTS = [
  "clean", "collapse", "esc", "parseDate", "weekdaysBetween", "cityHolidays",
  "daysBetween", "fmtAddress", "celebrationFor", "fmtPhone", "phoneDigits",
  "isSignPermit", "suppressesPlanTrack", "categorizeStatus", "formatBalance",
  "makePermit", "mergeRow", "permitCategories", "planTrack", "zonTrack",
  "statusDisplay", "splitEmails", "mailtoHref", "accelaV360Url",
  "safeDecode", "CONFIG"
];

function extractScript(html) {
  const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  if (matches.length !== 1) {
    throw new Error("Expected exactly one inline <script>, found " + matches.length);
  }
  return matches[0][1];
}

function load(overrides) {
  const html = fs.readFileSync(HTML_PATH, "utf8");
  let js = extractScript(html);
  const idx = js.lastIndexOf(TAIL);
  if (idx < 0) throw new Error("Could not find the IIFE closing '" + TAIL + "'");
  const hook = "\nglobalThis.__dash = {" + EXPORTS.join(",") + "};\n";
  js = js.slice(0, idx) + hook + js.slice(idx);

  const noop = () => {};
  const storage = { getItem: () => null, setItem: noop, removeItem: noop };
  const document = {
    readyState: "loading",
    addEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null
  };
  const sandbox = Object.assign({
    console, document, localStorage: storage, sessionStorage: storage,
    navigator: {}, location: { search: "", href: "", hash: "" },
    setTimeout, clearTimeout, URLSearchParams, Map, Set, Date, Intl
  }, overrides || {});
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox, { filename: "Permit_Review_Dashboard.html#script" });
  return sandbox.__dash;
}

module.exports = { load, extractScript, HTML_PATH };
