// TRIAL-70-G: no development tool may start a browser that can reach anything
// but this computer. The refusing proxy is tried here without a browser; the
// browser scenarios prove it with real clicks before they run
// (checkNothingGetsOut in tools/browser_smoke.cjs).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const tools = path.join(__dirname, '..', '..', 'tools');
const {launchOffline, startRefusingProxy, isReserved, isBrowsersOwn} = require('../../tools/offline_browser.cjs');

function sources(dir) {
  return fs.readdirSync(dir, {withFileTypes: true}).filter(e => e.name !== 'node_modules').flatMap(e =>
    e.isDirectory() ? sources(path.join(dir, e.name)) : /\.(cjs|mjs|js)$/.test(e.name) ? [path.join(dir, e.name)] : []);
}

test('every tool starts its browser through launchOffline', () => {
  const users = [];
  for (const file of sources(tools)) {
    const name = path.relative(tools, file).split(path.sep).join('/'), text = fs.readFileSync(file, 'utf8');
    if (!/require\(['"]playwright['"]\)/.test(text)) continue;
    assert.doesNotMatch(text, /\.(launch|launchPersistentContext|launchServer|connect|connectOverCDP)\(/, name);
    assert.match(text, /launchOffline\(chromium/, name);
    users.push(name);
  }
  assert.ok(users.includes('browser_smoke.cjs') && users.includes('manual/capture.cjs') && users.length >= 8, users.join());
});

test('the proxy refuses http and https addresses and writes down the host', async () => {
  const proxy = await startRefusingProxy();
  try {
    const status = await new Promise((resolve, reject) => http.get({host: '127.0.0.1', port: proxy.port,
      path: 'http://city.example.com/record?id=1', headers: {Host: 'city.example.com'}}, r => { r.resume(); resolve(r.statusCode); }).on('error', reject));
    assert.equal(status, 403);
    const line = await new Promise((resolve, reject) => {
      const s = net.connect(proxy.port, '127.0.0.1', () => s.write('CONNECT Accela.Example.Invalid:443 HTTP/1.1\r\nHost: accela.example.invalid:443\r\n\r\n'));
      s.once('data', d => { resolve(String(d).split('\r\n')[0]); s.destroy(); }); s.on('error', reject);
    });
    assert.equal(line, 'HTTP/1.1 403 Forbidden');
    assert.deepEqual(proxy.refused, ['city.example.com', 'accela.example.invalid']);
  } finally { await proxy.stop(); }
});

test('Chromium and Edge get the same block, and a real site ends the program with an error', async () => {
  const before = process.exitCode, say = console.error, said = [];
  for (const options of [undefined, {channel: 'msedge', args: ['--lang=en']}]) {
    let got;
    const fake = {launch: async o => { got = o; return {close: async () => {}}; }};
    const browser = await launchOffline(fake, options), port = /--proxy-server=http:\/\/127\.0\.0\.1:(\d+)/.exec(got.args.join(' '))[1];
    assert.equal(got.channel, options && options.channel);
    assert.ok(got.args.some(a => a.startsWith('--host-resolver-rules=MAP * ~NOTFOUND')));
    if (options) assert.equal(got.args[0], '--lang=en');
    const ask = host => new Promise((resolve, reject) => http.get({host: '127.0.0.1', port, path: 'http://' + host + '/'}, r => { r.resume(); resolve(); }).on('error', reject));
    await ask('page.test'); await ask('update.gvt1.com');
    if (options) await ask('permits.city.gov');
    console.error = t => said.push(t);
    try { await browser.close(); } finally { console.error = say; }
    assert.equal(process.exitCode, options ? 1 : before);
  }
  process.exitCode = before;
  assert.deepEqual(said, ['REFUSED: a page tried to reach permits.city.gov. Tests may only use this computer.']);
});

test('only reserved names and the browser makers are not a page reaching out', () => {
  for (const host of ['madison-prod-av.accela.com', 'www.cityofmadison.com', 'notgoogle.com', 'google.com.city.gov', 'example.com.city.gov', '192.0.2.1'])
    assert.equal(isReserved(host) || isBrowsersOwn(host), false, host);
  assert.ok(isReserved('accela.example.invalid') && isReserved('audit.test') && isBrowsersOwn('accounts.google.com') && isBrowsersOwn('redirector.gvt1.com'));
});

test('browser shutdown failure still releases the offline proxy', async () => {
  let port;
  const browser = await launchOffline({launch: async opts => {
    port = Number(opts.args.find(a => a.startsWith('--proxy-server=')).split(':').pop());
    return {close: async () => { throw new Error('synthetic close failure'); }};
  }});
  await assert.rejects(browser.close(), /synthetic close failure/);
  const probe = net.createServer();
  try {
    await new Promise((resolve, reject) => {
      probe.once('error', reject);
      probe.listen(port, '127.0.0.1', resolve);
    });
  } finally { if (probe.listening) probe.close(); }
});
