// TRIAL-93-L: Site Plan answers that hold its two readers to each other: the
// shared scanner (scanLandUseRows, 56-land-use.js) and DOMParser
// (readLandUseDocument). Written by hand. tests/js/land-use-scan.test.js checks
// them in Node; tools/smoke/landuse.cjs compares every one with the browser's
// own DOMParser. Synthetic values only.
"use strict";
const NS = "Land_x0020_Use_x0020_Active_x0020_Workflow_x0020_Tasks", NAME = "Land Use Active Workflow Tasks";
const wrap = (rows, root) => '<?xml version="1.0" encoding="utf-8"?>\n<Report ' + (root || 'xmlns="' + NS + '" Name="' + NAME + '"') +
  '><TaskTablix><Details_Collection>\n' + rows + '\n</Details_Collection></TaskTablix></Report>\n';
const ID = "LNDUSE-2099-00001", ID2 = "LNDUSE-2099-00002";
const det = (more, id) => '<Details Det_RecordId="' + (id || ID) + '" Det_Task="Zoning"' + (more ? " " + more : "") + " />";
const one = more => [Object.assign({RecordId: ID, Task: "Zoning"}, more)];
const plain = wrap(det());

// {name, text, by, rows}  read: by "scanner" (DOMParser never used) or
//                         "parser" (the scanner hands it over), to these rows
// {name, text, by, error} refused by that reader's path with this message
const CASES = [
  {name: "textbox columns", text: wrap(det('Det_TaskStatus="In Review"') + det("", ID2)), by: "scanner",
    rows: one({TaskStatus: "In Review"}).concat([{RecordId: ID2, Task: "Zoning"}])},
  {name: "field-named columns", text: wrap('<Details RecordId="' + ID + '" Task="Zoning" Comments="ok"/>'), by: "scanner", rows: one({Comments: "ok"})},
  {name: "both spellings in different columns", text: wrap(det('Comments="ok"')), by: "scanner", rows: one({Comments: "ok"})},
  {name: "only the first Det_ is the prefix", text: wrap(det('Det_Det_X="1" XDet_Y="2"')), by: "scanner", rows: one({Det_X: "1", XDet_Y: "2"})},
  {name: "a column missing from one row", text: wrap(det('Det_Comments="a"') + det("", ID2)), by: "scanner",
    rows: one({Comments: "a"}).concat([{RecordId: ID2, Task: "Zoning"}])},
  {name: "columns named like object members", text: wrap(det('Det_constructor="q" toString="z"')), by: "scanner", rows: one({constructor: "q", toString: "z"})},
  {name: "references and a line break", text: wrap(det('Det_Comments="A &amp; B &#233; &lt;x&gt;\n y"')), by: "scanner", rows: one({Comments: "A & B \u00e9 <x>  y"})},
  {name: "nested task rows", text: wrap('<Details Det_RecordId="' + ID + '" Det_Task="Zoning"><Sub><Details Det_RecordId="' + ID2 + '" Det_Task="Fire"/></Sub></Details>'),
    by: "scanner", rows: one().concat([{RecordId: ID2, Task: "Fire"}])},
  {name: "another element's columns are not a row's", text: wrap('<Header Det_Task="no" Task="no"/>' + det()), by: "scanner", rows: one()},
  {name: "an empty answer", text: wrap(""), by: "scanner", rows: []},
  {name: "a byte-order mark", text: "\ufeff" + plain, by: "scanner", rows: one()},
  {name: "the source that answered", text: plain.replace("<Report ", '<Report DashboardSource="database" '), by: "scanner", rows: one(), via: "database"},
  {name: "the report published under another name", text: wrap(det(), 'xmlns="LandUseActiveWorkflowTasks"'), by: "scanner", rows: one()},
  {name: "the report known by its Name only", text: wrap(det(), 'Name="' + NAME + '"'), by: "parser", rows: one()},
  {name: "a prefixed root attribute (the report server's own export)", by: "parser", rows: one(),
    text: wrap(det(), 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="a b" Name="' + NAME + '" xmlns="' + NS + '"')},
  {name: "a column in both spellings, the same value", text: wrap(det('RecordId="' + ID + '"')), by: "parser", rows: one()},
  {name: "a column in both spellings, different values", text: wrap(det('RecordId="' + ID2 + '"')), by: "parser", error: /conflicting columns/},
  {name: "a repeated attribute", text: wrap(det('Det_Comments="a" Det_Comments="b"')), by: "parser", error: /as XML|conflicting columns/},
  {name: "a task row from another report", text: wrap(det() + '<Details xmlns="Other" Det_RecordId="' + ID + '" Det_Task="Fire"/>'), by: "parser",
    error: /outside the Site Plan report/, browserOnly: true},
  {name: "another report", text: wrap(det(), 'xmlns="Permit_Active_Workflow" Name="Permit_Active_Workflow"'), by: "parser", error: /different report/},
  {name: "a cut-off answer", text: plain.slice(0, -20), by: "parser", error: /as XML/},
  {name: "a bare ampersand", text: wrap(det('Det_Comments="a & b"')), by: "parser", error: /as XML/, browserOnly: true},
  {name: "an answer that is blank", text: "  ", by: "neither", error: /came back empty/},
  {name: "a sign-in page", text: "<!doctype html><html></html>", by: "neither", error: /looks like a web page/},
  {name: "no Task column", text: wrap('<Details Det_RecordId="' + ID + '"/>'), by: "scanner", error: /Missing column\(s\): Task/},
  {name: "a row without its task", text: wrap(det() + '<Details Det_RecordId="' + ID2 + '" Det_Task=""/>'), by: "scanner", error: /missing their task name/},
  {name: "a bad record number", text: wrap(det("", "zzz")), by: "scanner", error: /does not hold record numbers/},
];
module.exports = {NS, CASES};
