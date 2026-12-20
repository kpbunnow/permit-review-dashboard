"use strict";
// IPERF (7.33): the plain-answer reader (scanSourceRows, 50-xml-ingest.js)
// reads the server's database answers without DOMParser. These are its
// hand-written results; the browser scenario "IPERF: the plain-answer reader"
// (tools/smoke/sources.cjs) compares the same cases with Chromium's DOMParser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const {load} = require('./harness');
const {NS, CASES} = require('../fixtures/xml_scan_cases.cjs');

const D = load();
const plain = (v) => JSON.parse(JSON.stringify(v));
const scan = (text) => plain(D.scanSourceRows(text, NS));
const byName = Object.fromEntries(CASES.map(([name, text]) => [name, text]));

test('IPERF: every case is read or refused as written by hand', () => {
  for (const [name, text, expect] of CASES) {
    const got = D.scanSourceRows(text, NS);
    if (expect === 'rows') assert.ok(got, name + ': should be read');
    else assert.equal(got, null, name + ': should go to DOMParser');
  }
});

test('IPERF: values follow the XML rules for attribute values', () => {
  assert.deepEqual(scan(byName['plain rows']), {rows: [{RecordID: 'BLD-2099-00001', A: '1', B: 'two'}, {RecordID: 'BLD-2099-00001', A: '3'}], via: 'database'});
  assert.equal(scan(byName['the five named references']).rows[0].A, '& < > " \'');
  assert.equal(scan(byName['decimal and hex references']).rows[0].A, 'AB\u{1F600}\n\t\r');
  assert.equal(scan(byName['a literal line break, CRLF and tab become one space each']).rows[0].A, 'one two three four five');
  assert.equal(scan(byName['single-quoted value holding a double quote']).rows[0].A, 'say "hi"');
  assert.deepEqual(scan(byName['spaces around the equals sign']).rows[0], {RecordID: 'BLD-2099-00001', A: '1', B: '2'});
  assert.equal(scan(byName['an empty value']).rows[0].A, '');
  assert.deepEqual(scan(byName['an empty answer']).rows, []);
  assert.deepEqual(scan(byName['a self-closing root']), {rows: [], via: ''});
  assert.deepEqual(scan(byName['a Details element with children']).rows.map((r) => r.A), ['1', '2', '3']);
});

test('IPERF: parseSourceRows gives the same rows, checks and errors by either reader', () => {
  const spec = {namespace: NS, what: 'example', check: (r) => r.A === 'bad' ? 'A is bad' : '', inScope: (r) => r.A !== 'skip', maxRows: 3};
  const rows = D.parseSourceRows(byName['plain rows'], 'The example', spec);
  assert.deepEqual(plain(rows), [{RecordID: 'BLD-2099-00001', A: '1', B: 'two'}, {RecordID: 'BLD-2099-00001', A: '3'}]);
  assert.equal(rows.via, 'database');
  const skip = D.parseSourceRows(byName['plain rows'].replace('A="3"', 'A="skip"'), 'The example', spec);
  assert.equal(skip.length, 1); assert.equal(skip.scopeSkipped, 1);
  assert.throws(() => D.parseSourceRows(byName['plain rows'].replace('A="3"', 'A="bad"'), 'The example', spec), /unexpected layout: A is bad/);
  const four = byName['plain rows'].replace('</Details_Collection>', '<Details A="5" /><Details A="6" /></Details_Collection>');
  assert.throws(() => D.parseSourceRows(four, 'The example', spec), (e) => e.stage === 'parse' && /The example/.test(e.message));
  // Refused by the scanner, then by DOMParser with its own message.
  assert.throws(() => D.parseSourceRows(byName['tags that do not nest'], 'The example', spec), /as XML/);
  assert.throws(() => D.parseSourceRows('', 'The example', spec), /came back empty/);
});

test('IPERF: every database fixture the server shape describes is read without DOMParser', () => {
  const dir = path.join(__dirname, '../fixtures');
  let read = 0, total = 0;
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.xml'))) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    const ns = (/<Report\b[^>]*\bxmlns="([^"]+)"/.exec(text) || [])[1];
    if (!ns || !/^Dashboard/.test(ns)) continue;
    total++;
    if (D.scanSourceRows(text.replace(/^\uFEFF/, ''), ns)) read++;
  }
  assert.ok(total >= 10, total + ' database fixtures');
  assert.equal(read, total, 'every database fixture is read by the scanner');
});

test('Database XML leaves unpaired surrogate handling to the browser', () => {
  const xml = byName['plain rows'];
  assert.equal(scan(xml.replace('two', '\uD800')), null);
  assert.equal(scan(xml.replace('two', '\uDC00')), null);
  assert.equal(scan(xml.replace('two', '\uD83D\uDE00')).rows[0].B, '\u{1F600}');
});
