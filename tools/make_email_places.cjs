// Where a message made in Email Template Studio can be offered: main view,
// sub view, and each filter staff can pick there (7.71, D-104). Read from the
// dashboard's own views, so a new view or a renamed card cannot be missed.
// Also every message the dashboard offers now, ready to edit; a disabled one
// has no text yet. Blank Email has none to edit.
// Writes the `var places=` and `var shipped=` lines of
// tools/Email_Template_Studio.html (tools/email_templates.py reads the first).
// tests/js/studio.test.js checks both. Run after the dashboard is built.
//   node tools/make_email_places.cjs [--check]
"use strict";
const fs = require("fs"), path = require("path");
const {load} = require("../tests/js/harness");
const STUDIO = path.join(__dirname, "Email_Template_Studio.html");
const LINE = /^var places=.*;$/m, SHIPPED = /^var shipped=.*;$/m;

// Cards about missing data, not about the permit: no message to an applicant
// belongs there.
const NO_MESSAGE = new Set(["Other", "Issued Date Unreadable", "Inspections Not Loaded"]);

function places() {
  const D = load();
  const cards = [["card_inline", D.CAT_IN_LINE], ["card_review", D.CAT_NEEDS_REV], ["card_applicant", D.CAT_ON_APPL],
    ["card_done", D.CAT_REV_DONE], ["card_ready", D.CAT_READY], ["card_other", D.CAT_OTHER]];
  const html = fs.readFileSync(path.join(__dirname, "..", "src", "template.html"), "utf8");
  const queue = v => [ "queue_" + v, new RegExp('<option value="' + v + '"[^>]*>([^<]+)<').exec(html)[1] ];
  function filters(v) {
    const out = [["manual", "Any Record"]], record = D.REVIEW_TRACKS[v.track].kind === "record";
    cards.forEach(([code, cat]) => {
      const name = D.categoryLabel(cat, v.id);
      if ((v.hideCategories || []).includes(cat) || NO_MESSAGE.has(name)) return;
      out.push([code, name]);
      // The two smaller choices under Needs Review, in the review views.
      if (code === "card_review" && !record && !v.online) D.NEEDS_REVIEW_SUBS.forEach(s =>
        out.push([s.value === D.SUB_UNDER ? "sub_under" : "sub_received", name + ": " + s.label]));
    });
    // The Queue list. My Review Queue is about who reads it, not the record.
    // Issued Permits and Certificate Of Occupancy have no such choice that
    // tells their permits apart.
    if (v.online) out.push(["queue_unassigned", v.queueOf ? "Unassigned In This Queue" : "Unassigned"]);
    else if (!record) {
      out.push(queue("unassigned"), queue("applicant"));
      (v.readyQueue ? ["ready", "lmone", "lmcheck", "bpapproved"] : ["overdue"]).forEach(q => out.push(queue(q)));
    }
    // Rules checked by the dashboard, older than the filters.
    if (["plan", "zon", "sign"].includes(v.id)) out.push(["waiting", "Every review still in line"]);
    if (["plan", "zon", "sign", "issue"].includes(v.id)) out.push(["issue", "Ready to issue or balance due, checked at issuance"]);
    if (v.id === "intake") out.push(["intake", "New online submission, with the online payment text"]);
    return out;
  }
  const any = label => [["manual", label]];
  return D.SECTIONS.map(s => {
    const own = D.REVIEW_TYPES.filter(v => (v.section || "bcr") === s.id), tabs = own.filter(v => !v.queueOf);
    const subs = tabs.map(v => {
      const kids = own.filter(k => k.queueOf === v.id);
      const groups = kids.filter(k => k.queueMain).concat([v], kids.filter(k => !k.queueMain))
        .map(k => [k.id, kids.length ? k === v ? v.queueSelfLabel || "All " + v.label : k.queueLabel : "", filters(k)]);
      if (kids.length) groups.unshift(["all_" + v.id, "Every queue", any("Any Record In " + v.label)]);
      return [v.id, v.label, groups];
    });
    // The review views share their messages (email scope "main").
    if (tabs.length > 1) subs.unshift(["all_reviews", "Building Code, Zoning And Sign/Letter", [["all_reviews", "", any("Any Record In These Views")
      .concat([["waiting", "Every review still in line"], ["issue", "Ready to issue or balance due, checked at issuance"]])]]]);
    if (tabs.length > 1) subs.unshift(["all_" + s.id, "All Views", [["all_" + s.id, "", any("Any Record In " + s.label)]]]);
    return [s.id, s.label, subs];
  });
}

function shipped() {
  const D = load(), pack = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "src", "email_templates.json"), "utf8"));
  const templates = [...D.EMAIL_TEMPLATES].filter(t => t.wording && !pack.templates.some(x => x.id === "dash_" + t.id)).map(t => ({
    id: "dash_" + t.id, view: D.BUILT_IN_PLACES[t.scope || "main"], name: t.label, rule: t.rule || "manual",
    subject: "{record} - {address} - " + t.label, body: [...(D.EMAIL_WORDING[t.wording] || [])].join("\n\n")}));
  return {templates: templates.concat(pack.templates), links: pack.links || {}};
}
const written = html => html.replace(LINE, () => "var places=" + JSON.stringify(places()) + ";")
  .replace(SHIPPED, () => "var shipped=" + JSON.stringify(shipped()).replace(/</g, "\\u003c") + ";");

module.exports = {places, shipped, written, STUDIO};
if (require.main === module) {
  const old = fs.readFileSync(STUDIO, "utf8"), now = written(old);
  if (process.argv.includes("--check")) {
    if (old !== now) { console.error("Run node tools/make_email_places.cjs"); process.exit(1); }
    console.log("OK: the Studio has the dashboard's views, filters and messages.");
  } else { fs.writeFileSync(STUDIO, now); console.log("Wrote the views, filters and messages of " + path.basename(STUDIO)); }
}
