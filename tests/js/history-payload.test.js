'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./harness');
const xml = n => '<Report xmlns="DashboardReviewHistory" Name="DashboardReviewHistory"><Details_Collection>' +
  '<Details RecordID="TEST-1" Task="Plan Review" Status="Approved" />'.repeat(n) + '</Details_Collection></Report>';

test('history body counts UTF-8 and decodes split multibyte characters', async () => {
  const D = load(); const expected='x'.repeat(65535)+'A😀éZ'; const bytes = new TextEncoder().encode(expected); let i=0;
  const body = new ReadableStream({pull(c){if(i===bytes.length)c.close();else c.enqueue(bytes.slice(i,i+++1));}});
  const result = await D.readReportBody(new Response(body), bytes.length);
  assert.equal(result.text, expected); assert.equal(result.bytes, bytes.length);
  assert.equal(D.reportUtf8Bytes(result.text), bytes.length);
});

test('history body cancels over budget with missing or misleading Content-Length', async () => {
  for(const headers of [{}, {'Content-Length':'1'}]) {
    const D=load(); let cancelled=false, generated=0;
    const body=new ReadableStream({pull(c){generated++;c.enqueue(new Uint8Array(8));},cancel(){cancelled=true;}});
    await assert.rejects(D.readReportBody(new Response(body,{headers}),16), e=>e.budget===true);
    assert.equal(cancelled,true); assert.ok(generated<8);
  }
});

test('declared oversized history is refused without reading', async () => {
  const D=load(); let reads=0, cancelled=false;
  const response={headers:new Headers({'Content-Length':'17'}),body:{cancel(){cancelled=true;return Promise.resolve();},getReader(){reads++;}}};
  await assert.rejects(D.readReportBody(response,16),e=>e.budget===true);
  assert.equal(reads,0); assert.equal(cancelled,true);
});

test('history row and value limits reject the whole answer', () => {
  const D=load(); D.CONFIG.HISTORY.MAX_ROWS=2;
  assert.equal(D.parseHistoryXml(xml(2)).length,2);
  assert.throws(()=>D.parseHistoryXml(xml(3)),e=>e.budget===true);
  D.CONFIG.HISTORY.MAX_VALUE_CHARS=10;
  assert.throws(()=>D.parseHistoryXml(xml(1)),e=>e.budget===true);
});

test('history oversized refresh preserves previous rows and a successful retry clears the error', async () => {
  let body=xml(1); const D=load({AbortController, fetch:async()=>new Response(body)});
  D.CONFIG.HISTORY.MAX_BYTES=1024;
  D.historyEnsure('plan',true); await D.HISTORY.loading;
  const previous=D.HISTORY.rows, at=D.HISTORY.at;
  body='x'.repeat(1025); D.historyEnsure('plan',true); await D.HISTORY.loading;
  assert.equal(D.HISTORY.rows,previous); assert.equal(D.HISTORY.at,at); assert.equal(D.HISTORY.error.budget,true);
  body=xml(0); D.historyEnsure('plan',true); await D.HISTORY.loading;
  assert.equal(D.HISTORY.error,null); assert.equal(D.HISTORY.rows.length,0);
});
