// Generated staff manual: navigation, search, print and keyboard access.
// Run by the screen browser area on Chromium and Windows Edge. Offline
// content only: a generated HTML answer on the synthetic loopback origin.
"use strict";
const {spawnSync} = require('node:child_process');
const os = require('node:os');
const {assert, fs, path, root, noSidewaysScroll} = require('../smoke/common.cjs');

module.exports = async function (scenario, origin) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'permit-manual-'));
  let html;
  try {
    const file = path.join(temp, 'manual.html');
    const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
    const built = spawnSync(python, [path.join(root, 'tools/build_manual.py'), '--out', file], {encoding:'utf8'});
    assert.equal(built.status, 0, built.stderr || built.stdout);
    html = fs.readFileSync(file, 'utf8');
  } finally { fs.rmSync(temp, {recursive:true, force:true}); }
  async function open(p) {
    await p.route(origin + '/staff-manual', r => r.fulfill({contentType:'text/html', body:html}));
    await p.goto(origin + '/staff-manual');
  }
  async function search(p, term) {
    await p.locator('#q').fill(term);
    await p.waitForFunction(() => !!document.getElementById('searchStatus').textContent);
    await p.waitForTimeout(220);
  }

  await scenario('Staff manual: search-hidden body links, next/previous and browser Back reveal the destination', async p => {
    await open(p);
    await search(p, 'Header buttons');
    assert.equal(await p.locator('#metrics').isVisible(), false);
    await p.locator('#header-buttons a[href="#metrics"]').click();
    await p.waitForFunction(() => location.hash === '#metrics');
    assert.equal(await p.locator('#q').inputValue(), '');
    assert.equal(await p.locator('#metrics').isVisible(), true);
    await p.locator('#metrics .chapter-nav a').first().click();
    await p.waitForFunction(() => location.hash === '#my-work-and-team');
    await p.goBack();
    await p.waitForFunction(() => location.hash === '#metrics');
    assert.equal(await p.locator('#metrics').isVisible(), true);
    await search(p, 'zzNoManualMatchzz');
    await p.locator('.top').click();
    assert.equal(await p.locator('#q').inputValue(), '');
    assert.equal(await p.locator('#toc > li.hidden').count(), 0);
  });

  await scenario('Staff manual: literal search, all links and full-guide print work without external requests', async p => {
    const external = [];
    p.on('request', r => { if (!r.url().startsWith(origin) && !r.url().startsWith('data:')) external.push(r.url()); });
    await open(p);
    const bad = await p.evaluate(() => [...document.querySelectorAll('a[href^="#"]')]
      .filter(a => !document.getElementById(a.getAttribute('href').slice(1))).map(a => a.outerHTML));
    assert.deepEqual(bad, []);
    await search(p, '[no matches]*');
    assert.equal(await p.locator('#noResults').isVisible(), true);
    await p.evaluate(() => { window.__printed = 0; window.print = () => window.__printed++; });
    await p.locator('#printManual').click();
    assert.equal(await p.evaluate(() => window.__printed), 1);
    await p.emulateMedia({media:'print', colorScheme:'dark'});
    assert.equal(await p.locator('#noResults').isVisible(), false);
    assert.equal(await p.locator('main .chapter:not(#noResults):visible').count(), 20);   // 19 chapters and the Index
    assert.equal(await p.locator('.print-contents').isVisible(), true);
    assert.equal(await p.locator('th').first().evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(255, 255, 255)');
    assert.deepEqual(external, []);
  });

  await scenario('Staff manual: enlarged pictures keep keyboard focus and return it on close', async p => {
    await open(p);
    const picture = p.locator('figure .zoom').first();
    await picture.focus();
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('#lightbox').isVisible(), true);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'closePicture');
    for (const key of ['Tab', 'Shift+Tab', '/']) {
      await p.keyboard.press(key);
      assert.equal(await p.evaluate(() => document.activeElement.id), 'closePicture');
    }
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#lightbox').isVisible(), false);
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('zoom')), true);
    await picture.click();
    await p.locator('#closePicture').click();
    assert.equal(await p.locator('#lightbox').isVisible(), false);
  });

  await scenario('Staff manual: contents and subsection links fit office, scaled and phone widths', async p => {
    await open(p);
    for (const [width, height] of [[1920,1080], [1536,864], [1280,720], [375,812]]) {
      await p.setViewportSize({width,height});
      await noSidewaysScroll(p);
      assert.equal(await p.locator('#toc a[href="#site-plan-review"]').isVisible(), true);
    }
    await p.locator('#toc a[href="#site-plan-review"]').click();
    await p.waitForFunction(() => location.hash === '#site-plan-review');
    assert.equal(await p.locator('#site-plan-review').isVisible(), true);
    assert.ok(await p.evaluate(() => Math.abs(document.getElementById('site-plan-review').getBoundingClientRect().top) < 100));
  });
};
