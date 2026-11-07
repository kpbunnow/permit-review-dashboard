// Syntax-check the dashboard's inline <script> without running it.
//   node tools/check_inline_js.js
// Exits non-zero (with line/column relative to the HTML file) on a syntax
// error. Fast enough to run after every edit to the HTML.
"use strict";
const fs = require("fs");
const vm = require("vm");
const { extractScript, HTML_PATH } = require("../tests/js/harness");

const html = fs.readFileSync(HTML_PATH, "utf8");
const js = extractScript(html);
// Offset line numbers so errors point at the real line in the HTML.
const lineOffset = html.slice(0, html.indexOf(js)).split("\n").length - 1;
try {
  new vm.Script(js, { filename: "Permit_Review_Dashboard.html", lineOffset });
  console.log("OK: inline script parses (" + js.length + " chars, starts at line " + (lineOffset + 1) + ")");
} catch (err) {
  console.error(err.stack.split("\n").slice(0, 5).join("\n"));
  process.exit(1);
}
