"use strict";
// 6.58: Copy List. The matching permits as a table for Excel or an email:
// one line per permit, tabs between cells, no formulas, HTML escaped.
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');

test('the table has the list columns and one line per permit', () => {
  const D = load();
  assert.deepEqual([...D.LIST_COPY_COLUMNS], ['Record', 'Address', 'Description', 'Staff', 'Status', 'Date', 'Days']);
  const t = D.listCopyTable([['TEST-2026-0001', '1 EXAMPLE ST', 'Deck', 'Pat Reviewer', 'Assigned', '12/01/2026', 7]]);
  assert.equal(t.text, 'Record\tAddress\tDescription\tStaff\tStatus\tDate\tDays\r\nTEST-2026-0001\t1 EXAMPLE ST\tDeck\tPat Reviewer\tAssigned\t12/01/2026\t7');
});

test('tabs and line breaks never split a cell', () => {
  const D = load();
  assert.equal(D.listCopyCell('two\tparts\r\nand a line'), 'two parts and a line');
  assert.equal(D.listCopyCell(null), '');
  assert.equal(D.listCopyCell(0), '0');
});

test('a value Excel would run as a formula is kept as text', () => {
  const D = load();
  ['=HYPERLINK("http://example.com")', '+1', '-new deck', '@SUM(A1)'].forEach(v => {
    assert.equal(D.listCopyCell(v), "'" + v);
  });
  assert.equal(D.listCopyCell('Deck - new'), 'Deck - new');
});

test('the HTML form escapes every value', () => {
  const D = load();
  const t = D.listCopyTable([['A&B', '<b>x</b>', '"q"', '', '', '', '']]);
  assert.match(t.html, /^<table border="1"/);
  assert.match(t.html, /<th>Record<\/th>/);
  assert.match(t.html, /<td>A&amp;B<\/td><td>&lt;b&gt;x&lt;\/b&gt;<\/td>/);
  assert.doesNotMatch(t.html, /<b>x/);
});

test('7.65: a list from an old, failed or downloaded report starts with a line that says so, also while a retry runs', () => {
  const D = load(), now = new Date(), live = o => Object.assign({ok: true, requested: true, loading: false, at: now, source: 'server'}, o);
  const note = (o, rt) => { D.STATE.reports = {main: live(o), landuse: live(o), tasks: live()}; return D.listCopyNote(rt || 'plan', now); };
  assert.equal(note({}), '');
  assert.equal(note({loading: true}), '', 'a refresh over a good copy');
  for (const o of [{ok: false, stale: true}, {ok: false, stale: true, loading: true}, {at: new Date(now - 6 * 3600e3)}, {source: 'file'}])
    for (const rt of ['plan', 'lu']) assert.match(note(o, rt), /^This list may be incomplete or out of date\. .*Check Accela\.$/, JSON.stringify(o) + rt);
  // One that never arrived: failed, being tried again, or on its first load.
  for (const o of [{ok: false, at: null}, {ok: false, at: null, loading: true}]) {
    assert.match(note(o), /(could not be loaded|is still loading)\. Check Accela\.$/, JSON.stringify(o));
    D.STATE.reports = {main: live(), tasks: live(o)};
    assert.match(D.listCopyNote('sign', now), /^This list may be incomplete/, 'Zoning letters may be missing');
    assert.equal(D.listCopyNote('plan', now), '', 'assignments decide no Building Code row');
  }
  assert.match(note({missingPermits: 3}), /no summary for 3 issued permits/);
  const t = D.listCopyTable([['TEST-2099-0001', '', '', '', '', '', '']], null, 'Old <copy>');
  assert.deepEqual(t.text.split('\r\n').map(l => l.split('\t')[0]), ['Old <copy>', 'Record', 'TEST-2099-0001']);
  assert.match(t.html, /<th colspan="7">Old &lt;copy&gt;<\/th>/);
});

test('7.65: a subtask is named first on its row', () => {
  const D = load();
  assert.equal(D.rowTaskName('LM Agency Verification \u203a Fire Review'), 'Fire Review (LM Agency Verification)');
  assert.equal(D.rowTaskName('Planning Review'), 'Planning Review');
});

test('7.68: a pasted record number opens its Accela record; the text form and every other cell are unchanged', () => {
  const D = load(), record = {record_id: 'TEST-2099-0001', accela_id1: '99&"X', accela_id2: '00000', accela_id3: '00001'};
  const cells = () => ['TEST-2099-0001', '1 EXAMPLE ST', '', '', 'Assigned', '', ''];
  const t = D.listCopyTable([D.copyRowLinked(cells(), 0, record)]), plain = D.listCopyTable([cells()]);
  assert.equal(t.text, plain.text);
  const link = t.html.match(/<td><a href="([^"]*)">TEST-2099-0001<\/a><\/td>/);
  assert.equal(link[1].replace(/&amp;/g, '&'), D.accelaLinkFor(record).url, 'the address its number has in the list');
  assert.equal(t.html.replace(/<a [^>]*>|<\/a>/g, ''), plain.html);
  // No key, two reports that disagree on it, or an address that is not https: the number alone.
  for (const p of [{}, {record_id: 'TEST-2099-0001'}, Object.assign({}, record, {identity_conflict: true, accela_keys: ['a', 'b']})])
    assert.equal(/<a /.test(D.listCopyTable([D.copyRowLinked(cells(), 0, p)]).html), !!D.accelaLinkFor(p).url, JSON.stringify(p));
  assert.equal(D.listCopyTable([D.copyRowLinked(cells(), 0, {})]).html, plain.html);
});
