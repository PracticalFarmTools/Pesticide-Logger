#!/usr/bin/env node
/**
 * Browser smoke test — one phone-sized run through the paths a buyer hits
 * first. Maintainer tooling: never precached, never loaded by the app.
 *
 *   cd tools/smoke && npm ci
 *   (from repo root) python3 -m http.server 8000 &
 *   node tools/smoke/smoke.js
 *
 * Env: SMOKE_URL (default http://localhost:8000/), CHROME_PATH (default
 * /usr/local/bin/google-chrome or Playwright's bundled Chromium),
 * SMOKE_SHOTS=dir to save a screenshot per step.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const BASE = (process.env.SMOKE_URL || 'http://localhost:8000/').replace(/\/?$/, '/');
const CHROME = process.env.CHROME_PATH || [
  '/usr/local/bin/google-chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
].find((p) => fs.existsSync(p));
const SHOTS = process.env.SMOKE_SHOTS || '';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// Shaped like /api/epa for 524-549 after the July 2026 transfer. No active
// ingredients on purpose: the smoke still walks the AI chip later.
const EPA_ROUNDUP = {
  name: 'ROUNDUP POWERMAX 3 HERBICIDE', epaRegNo: '105211-60', status: 'Active', cancelled: false, rup: false,
  signalWord: 'Caution', activeIngredients: [], company: 'RUVEON LLC',
  labelUrl: 'https://www3.epa.gov/pesticides/chem_search/ppls/000524-00549-20230406.pdf', labelAcceptedDate: '04/06/2023',
  altBrandNames: ['ROUNDUP POWER MAX HERBICIDE'], matchedBy: 'transfer', requestedRegNo: '524-549',
  previousCompany: 'BAYER CROPSCIENCE LP', transferredDate: '07/01/2026', source: 'EPA PPLS'
};
const EPA_ENTRUST = {
  name: 'ENTRUST SC NATURALYTE INSECT CONTROL', epaRegNo: '62719-621', status: 'Active', cancelled: false, rup: false,
  signalWord: 'Caution', activeIngredients: [{ name: 'Spinosad', percent: 22.5 }], company: 'CORTEVA AGRISCIENCE LLC',
  labelUrl: 'https://www3.epa.gov/pesticides/chem_search/ppls/062719-00621.pdf', altBrandNames: [], types: ['INSECTICIDE'], source: 'EPA PPLS'
};
const LABEL_FILE = '062719-00621-20260611.pdf';
const LABEL_ENTRUST = {
  reg: '62719-621', name: 'Entrust® SC',
  newest: { file: LABEL_FILE, date: 'June 11, 2026', url: 'https://www3.epa.gov/pesticides/chem_search/ppls/' + LABEL_FILE }, source: 'EPA label PDF', checkedAt: '2026-09-26T12:00:00Z',
  files: [{ file: LABEL_FILE, date: 'June 11, 2026', url: 'https://www3.epa.gov/pesticides/chem_search/ppls/' + LABEL_FILE, pages: 73, scanned: false }],
  rei: [{ text: 'Do not enter or allow worker entry into treated areas during the restricted entry interval (REI) of 4 hours.', page: 10, file: LABEL_FILE, date: 'June 11, 2026' }],
  phi: [
    { text: 'Do not apply within 1 day of harvest.', page: 22, file: LABEL_FILE, date: 'June 11, 2026', near: 'Sweet corn Field corn' },
    { text: 'Do not apply within 7 days of harvest.', page: 30, file: LABEL_FILE, date: 'June 11, 2026', near: 'Grapes' }
  ],
  groups: [
    { code: '5', kind: 'INSECTICIDE', system: 'IRAC', text: 'GROUP 5 INSECTICIDE', page: 1, file: LABEL_FILE, date: 'June 11, 2026' }
  ]
};

let step = 0;
async function stage(page, name, fn) {
  step += 1;
  process.stdout.write(`${step}. ${name} … `);
  await fn();
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `${String(step).padStart(2, '0')}-${name.replace(/\W+/g, '-').toLowerCase()}.png`) });
  }
  console.log('ok');
}

function must(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function fillFocused(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const id = el.id || el.className;
    const set = (v) => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (el.tagName === 'SELECT') {
      const opt = Array.from(el.options).find((o) => o.value && o.value !== '__new__');
      if (opt) set(opt.value);
    } else if (el.type === 'time') set('08:30');
    else if (el.type === 'date') set(new Date().toISOString().slice(0, 10));
    else if (el.type === 'number') set('12');
    else if (el.type === 'checkbox') { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); }
    else set('Smoke ' + (el.name || el.id || 'value'));
    return id;
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 400, height: 850 }, userAgent: IPHONE_UA, acceptDownloads: true });
  await ctx.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const toast = () => page.textContent('#toast');
  const epaCalls = [];
  await page.route('**/api/epa?*', (route) => {
    const url = route.request().url();
    epaCalls.push(url);
    const reg = new URL(url).searchParams.get('reg') || '';
    const results = reg === '524-549' ? [EPA_ROUNDUP] : reg === '62719-621' ? [EPA_ENTRUST] : [];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results, query: { reg } }) });
  });
  await page.route('**/api/label?*', (route) => {
    const reg = new URL(route.request().url()).searchParams.get('reg');
    const body = reg === '62719-621' ? LABEL_ENTRUST : { reg, files: [], rei: [], phi: [], notFound: true };
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const naipCalls = [];
  const TILE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  await page.route('https://imagery.nationalmap.gov/**', (route) => {
    naipCalls.push(route.request().url());
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG });
  });
  const chips = () => page.$$eval('.missing-field-chip', (cs) => cs.map((c) => c.dataset.missingField));

  try {
    await stage(page, 'start page: Maine, my crop on my land, open the logger', async () => {
      await page.goto(BASE + 'start.html');
      await page.selectOption('#start-state', 'ME');
      await page.click('.class-pick-card[data-class="private"]');
      const href = await page.getAttribute('#start-try', 'href');
      must(href.includes('state=ME') && href.includes('class=private'), 'handoff link carries state + class: ' + href);
      await Promise.all([page.waitForURL(/index\.html/), page.click('#start-try')]);
    });

    await stage(page, 'first run: class sentence waits for a state; farm save opens Add a field', async () => {
      await page.waitForSelector('#first-run-farm:not([hidden])');
      must(await page.inputValue('#first-run-state') === 'ME', 'state preset from start page');
      must(await page.isVisible('#class-pick-hint'), 'state picked, so the class sentence shows');
      must(!(await page.isVisible('#class-pick-both-hint')), 'both-book hint waits for a commercial pick');
      await page.fill('#first-run-farm-name', 'Smoke Farm');
      await page.click('#first-run-farm button[type=submit]');
      await page.waitForTimeout(400);
      must(await page.isVisible('#fields-add-pane'), 'farm save lands on Add a field');
      must(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'field-name', 'field name focused');
      must(/Step 2 of 3/.test(await toast()), 'toast names the step');
    });

    await stage(page, 'first field save opens EPA lookup', async () => {
      await page.fill('#field-name', 'North 40');
      await page.fill('#field-acres', '5');
      await page.fill('#field-location', 'East of barn, Augusta ME');
      await page.click('#field-form button[type=submit]');
      await page.waitForTimeout(400);
      must(await page.isVisible('#products-epa-pane'), 'field save lands on EPA lookup');
      must(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'epa-search-input', 'EPA box focused');
    });

    await stage(page, 'EPA lookup: label-style transferred number keeps the jug number', async () => {
      await page.fill('#epa-search-input', 'EPA Reg. No. 000524-00549');
      await page.press('#epa-search-input', 'Enter');
      await page.waitForSelector('.epa-result-notice', { timeout: 10000 });
      must(epaCalls.some((u) => u.includes('reg=524-549')), 'client sent the bare number: ' + epaCalls.join(' '));
      const notice = await page.textContent('.epa-result-notice');
      must(/moved to RUVEON LLC as 105211-60/.test(notice), 'transfer notice: ' + notice);
      const omri = await page.getAttribute('.epa-omri a', 'href');
      must(/omri\.org\/omri-search\?query=ROUNDUP/.test(omri || ''), 'each EPA result links to OMRI’s own search: ' + omri);
      await page.click('.epa-result-alts [data-epa-alt="0"]');
      await page.waitForTimeout(300);
      must(await page.inputValue('#prod-epa') === '524-549', 'form keeps the jug number');
      must(await page.inputValue('#prod-name') === 'ROUNDUP POWER MAX HERBICIDE', 'alt brand name used');
      must(/BAYER/.test(await page.inputValue('#prod-company')), 'registrant on the jug');
    });

    await stage(page, 'first product save opens Log with field and product picked', async () => {
      await page.click('#prod-save-btn');
      await page.waitForTimeout(500);
      must(await page.isVisible('#tab-log'), 'product save lands on Log');
      must(await page.$eval('#app-field', (s) => s.selectedOptions[0] && s.selectedOptions[0].textContent) === 'North 40', 'field preselected');
      must(/ROUNDUP POWER MAX/.test(await page.$eval('#app-products .apr-product', (s) => s.selectedOptions[0] && s.selectedOptions[0].textContent)), 'product preselected');
      must(await page.isHidden('#dash-first-run'), 'first-run card gone once set up');
    });

    await stage(page, 'strict save refuses, names REI, first chip unobstructed', async () => {
      await page.fill('#app-crop', 'Potatoes');
      if (await page.isVisible('#app-pest')) await page.fill('#app-pest', 'Weeds');
      await page.fill('#app-products .apr-rate', '22');
      if (await page.isVisible('#app-applicator')) await page.fill('#app-applicator', 'Jane Smith');
      await page.click('#app-save-btn');
      await page.waitForTimeout(700);
      const t = await toast();
      must(/REI/.test(t) && /incomplete draft/.test(t), 'refusal leads with the REI step: ' + t);
      const tg = await page.evaluate(() => {
        const el = document.querySelector('#toast');
        const tr = el.getBoundingClientRect();
        const d = document.querySelector('#app-save-draft-btn').getBoundingClientRect();
        return { pe: getComputedStyle(el).pointerEvents, clear: tr.bottom <= d.top || tr.top >= d.bottom };
      });
      must(tg.pe === 'none' && tg.clear, 'toast ignores taps and clears Save incomplete draft: ' + JSON.stringify(tg));
      const c = await chips();
      must(c.includes('active_ingredient') && c.includes('sky') && !c.includes('rei_hours'),
        'chips name AI and Maine outdoor sky; REI is “where applicable”, not a chip: ' + c);
      const hit = await page.evaluate(() => {
        const chip = document.querySelector('.missing-field-chip');
        const r = chip.getBoundingClientRect();
        const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el === chip || chip.contains(el);
      });
      must(hit, 'first Missing chip is not covered by the tab nav or Save bar');
    });

    await stage(page, 'AI chip opens the product editor; fill from label and return', async () => {
      await page.click('.missing-field-chip[data-missing-field="active_ingredient"]');
      await page.waitForTimeout(500);
      must(await page.isVisible('#prod-ai'), 'product editor open on AI');
      await page.fill('#prod-ai', 'Glyphosate 48.7%');
      await page.fill('#prod-rei', '4');
      await page.fill('#prod-phi', '14');
      await page.click('#prod-save-btn');
      await page.waitForTimeout(600);
      must(await page.isVisible('#app-save-btn'), 'returned to the spray log');
    });

    await stage(page, 'fill every remaining chip, save FIELDS COMPLETE, history Edit on screen', async () => {
      for (let i = 0; i < 20; i += 1) {
        await page.click('#app-save-btn');
        await page.waitForTimeout(600);
        const c = await chips();
        if (!c.length || !(await page.isVisible('.missing-field-chip'))) break;
        await page.click(`.missing-field-chip[data-missing-field="${c[0]}"]`);
        await page.waitForTimeout(400);
        const filled = await fillFocused(page);
        must(filled, 'chip ' + c[0] + ' focused an input');
      }
      must(/saved/i.test(await toast()), 'record saved: ' + await toast());
      await page.click('#log-mode-history');
      await page.waitForTimeout(400);
      must(await page.locator('.badge-complete', { hasText: 'Fields complete' }).first().isVisible(), 'Fields complete badge');
      const edit = await page.evaluate(() => {
        const b = document.querySelector('[data-edit-app]').getBoundingClientRect();
        return { left: b.left, right: b.right, w: innerWidth, scroll: document.documentElement.scrollWidth };
      });
      must(edit.left >= 0 && edit.right <= edit.w && edit.scroll <= edit.w, 'history Edit on screen: ' + JSON.stringify(edit));
    });

    await stage(page, 'Products Edit is on screen at 400px', async () => {
      await page.click('.tab-nav [data-tab="products"]');
      await page.click('#products-mode-library');
      const r = await page.evaluate(() => {
        const b = document.querySelector('[data-edit-product]').getBoundingClientRect();
        return { left: b.left, right: b.right, w: innerWidth, scroll: document.documentElement.scrollWidth };
      });
      must(r.left >= 0 && r.right <= r.w && r.scroll <= r.w, 'Edit visible without sideways scroll: ' + JSON.stringify(r));
    });

    await stage(page, 'iPhone Safari tab: Safari-can-clear banner leads Home; Not now yields to Keep this book', async () => {
      await page.click('.tab-nav [data-tab="dashboard"]');
      await page.waitForTimeout(300);
      must(await page.isVisible('#ios-storage-banner'), 'iOS storage banner shown');
      must(!(await page.isVisible('#dash-keep-book')) && !(await page.isVisible('#backup-banner')), 'one Home message at a time');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'ios-storage-banner.png') });
      await page.click('#ios-storage-dismiss');
      must(!(await page.isVisible('#ios-storage-banner')), 'dismissed');
      must(await page.isVisible('#dash-keep-book'), 'next Home message takes its place');
    });

    await stage(page, 'Reports: inspector packet downloads with the ME citation', async () => {
      await page.click('#tab-more');
      await page.click('#tab-more-menu [data-tab="reports"]');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#report-inspect-html')]);
      const html = fs.readFileSync(await dl.path(), 'utf8');
      const cite = await page.evaluate(() => STATE_LAWS.ME.citation.reference);
      must(html.includes(cite), 'packet cites ' + cite);
      must(html.includes('ROUNDUP POWER MAX HERBICIDE') && html.includes('524-549'), 'packet lists the product under the jug number');
    });

    await stage(page, 'Reports: WPS application info sheet (170.311) prints from the record', async () => {
      await page.click('#report-wps-info');
      const sheet = await page.textContent('#print-area .wps-info-sheet');
      must(await page.evaluate(() => window.__printed) >= 1, 'print dialog opened');
      ['North 40', 'ROUNDUP POWER MAX HERBICIDE', '524-549', 'Glyphosate 48.7%', '4 h', 'Not WPS compliance software']
        .forEach((v) => must(sheet.includes(v), 'sheet shows ' + v));
      if (SHOTS) {
        await page.emulateMedia({ media: 'print' });
        await page.setViewportSize({ width: 1000, height: 700 });
        await page.screenshot({ path: path.join(SHOTS, 'wps-application-info-print.png'), fullPage: true });
        await page.emulateMedia({ media: 'screen' });
        await page.setViewportSize({ width: 400, height: 850 });
      }
    });

    await stage(page, 'Log: Find a product with no library match looks it up at EPA and fills quick add', async () => {
      await page.click('.tab-nav [data-tab="log"]');
      await page.fill('#app-product-filter', 'EPA Reg No 62719-621');
      await page.waitForSelector('#app-epa-find:not([hidden])');
      await page.click('#app-epa-find');
      // The app's CSP blocks waitForFunction's eval-based polling.
      for (let i = 0; i < 40 && !/ENTRUST/.test(await page.inputValue('#qp-name')); i += 1) await page.waitForTimeout(250);
      must(/ENTRUST/.test(await page.inputValue('#qp-name')), 'quick add filled from EPA');
      must(await page.inputValue('#qp-epa') === '62719-621', 'quick add has the bare number');
      must(/Spinosad/.test(await page.inputValue('#qp-ai')), 'AI from EPA');
      must(await page.evaluate(() => document.activeElement && document.activeElement.id) === 'qp-rei', 'REI is next');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'quick-add-epa-filled.png') });
      await page.fill('#qp-rei', '4');
      await page.fill('#qp-phi', '1');
      await page.check('#qp-omri');
      await page.click('#quick-product-save');
      await page.waitForTimeout(300);
      const saved = await page.evaluate(() => {
        const sel = [...document.querySelectorAll('#app-products .apr-product')].map((x) => x.selectedOptions[0] && x.selectedOptions[0].textContent);
        return sel.some((t) => /ENTRUST/.test(t || ''));
      });
      must(saved, 'quick-added product dropped into the mix');
      await page.click('.tab-nav [data-tab="products"]');
      must(await page.locator('#products-library-pane', { hasText: 'ENTRUST' }).locator('text=EPA Active').first().isVisible(), 'saved as EPA-verified');
      must(await page.locator('.product-transfer-note').first().isVisible(), 'library shows the Roundup transfer note');
    });

    await stage(page, 'EPA results say OMRI Listed for products the farm marked', async () => {
      await page.click('#products-mode-epa');
      await page.fill('#epa-search-input', '62719-621');
      await page.press('#epa-search-input', 'Enter');
      await page.waitForSelector('.epa-result .epa-omri', { timeout: 10000 });
      const line = await page.textContent('.epa-result .epa-omri');
      must(/OMRI Listed/.test(line) && /in your library/.test(line), 'OMRI mark shown on the EPA result: ' + line);
    });

    await stage(page, 'Product form: Look up at EPA fills identity and keeps typed REI', async () => {
      await page.click('#products-mode-add');
      await page.fill('#prod-rei', '12');
      await page.selectOption('#prod-type', 'Other');
      await page.fill('#prod-epa', 'EPA Reg. No. 62719-621');
      await page.click('#prod-epa-lookup');
      for (let i = 0; i < 40 && !/ENTRUST/.test(await page.inputValue('#prod-name')); i += 1) await page.waitForTimeout(250);
      must(/ENTRUST/.test(await page.inputValue('#prod-name')), 'name filled from EPA');
      must(await page.inputValue('#prod-epa') === '62719-621', 'bare jug number');
      must(await page.inputValue('#prod-rei') === '12', 'typed REI kept — the label is the law');
      must(await page.inputValue('#prod-type') === 'Insecticide', 'type from EPA');
    });

    await stage(page, 'Product form: Find REI & PHI shows label sentences and types nothing', async () => {
      await page.fill('#prod-phi', '');
      await page.click('#prod-label-find');
      await page.waitForSelector('#prod-label-finder .label-finder-list li', { timeout: 10000 });
      const rei = await page.textContent('#prod-label-finder .label-finder-list');
      must(/restricted entry interval \(REI\) of 4 hours/.test(rei) && /p\. ?10|page 10/i.test(rei), 'REI sentence with page: ' + rei);
      must(await page.locator('#prod-label-finder mark', { hasText: '4 hours' }).count() === 1, 'amount marked');
      const href = await page.getAttribute('#prod-label-finder .label-finder-list a', 'href');
      must(href && href.endsWith(LABEL_FILE + '#page=10'), 'links the label page: ' + href);
      must(await page.locator('#prod-label-finder .label-finder-links a').count() === 2, 'links the newest label and EPA’s list');
      await page.fill('#prod-label-finder .label-finder-crop-input', 'Grapes');
      const phi = await page.$$eval('#prod-label-finder .label-finder-phi li', (li) => li.map((x) => x.textContent));
      must(phi.length === 1 && /7 days/.test(phi[0]), 'PHI list narrowed to the crop: ' + phi.join(' | '));
      must(await page.inputValue('#prod-rei') === '12' && await page.inputValue('#prod-phi') === '', 'REI/PHI inputs untouched');
      if (SHOTS) {
        await page.locator('#prod-label-finder .label-finder-links').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(SHOTS, 'label-finder.png') });
      }
      must(/GROUP 5 INSECTICIDE/i.test(await page.textContent('#prod-label-finder')), 'label finder surfaces PRN 2017-1 resistance group box');
      must((await page.inputValue('#prod-groups')) === '', 'label finder never auto-fills resistance group');
      await page.fill('#prod-epa', '999999-1');
      must(await page.isHidden('#prod-label-finder'), 'a new number closes the old sentences');
      await page.click('#prod-label-find');
      await page.waitForSelector('#prod-label-finder .label-finder-warn');
      must(/EPA has no product under 999999-1/.test(await page.textContent('#prod-label-finder')), 'unknown number says so');
      await page.fill('#prod-epa', '62719-621');
    });

    await stage(page, 'Fields list fits a phone without sideways scroll', async () => {
      await page.click('.tab-nav [data-tab="fields"]');
      await page.waitForTimeout(300);
      must(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), 'no sideways scroll at 400px');
      must(await page.locator('.field-table td[data-label]').first().isVisible(), 'field rows render as labeled cards');
    });

    await stage(page, 'Field mapper: sharp NAIP tiles up close, drawing bar on screen, a drawn square fills acres', async () => {
      await page.click('#fields-mode-map');
      await page.evaluate(() => fieldMap.setView([38.9075, -92.28], 18));
      await page.waitForSelector('#field-map img.leaflet-tile[src*="/USGSNAIPPlus/ImageServer/exportImage?"]', { state: 'attached', timeout: 10000 });
      must(naipCalls.length > 0 && naipCalls.every((u) => /&size=256,256&format=jpgpng/.test(u)), 'standard screen asks 256px NAIP tiles');
      const nav = await page.evaluate(() => document.querySelector('.tab-nav-wrap').getBoundingClientRect().top);
      const use = await page.evaluate(() => document.querySelector('#map-use').getBoundingClientRect().bottom);
      must(use <= nav, `Use this shape sits above the thumb bar (${use} > ${nav})`);
      if ((await page.getAttribute('#map-add-corners', 'aria-pressed')) !== 'true') await page.click('#map-add-corners');
      const box = await page.locator('#field-map').boundingBox();
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      for (const [dx, dy] of [[-60, -60], [60, -60], [60, 60], [-60, 60]]) {
        await page.mouse.click(cx + dx, cy + dy);
        await page.waitForTimeout(120);
      }
      must(/acres/.test(await page.textContent('#map-readout')), 'readout shows acres');
      must(await page.isEnabled('#map-use'), 'Use this shape enabled after 4 corners');
      await page.click('#map-use');
      must(Number(await page.inputValue('#field-acres')) > 0, 'field acres filled from the shape');
      await page.click('#fields-mode-map');
      await page.click('#map-clear');
      await page.click('#fields-mode-list');
    });

    await stage(page, 'Every tab fits a 360px phone; mode switch and Save stay one row', async () => {
      await page.setViewportSize({ width: 360, height: 780 });
      for (const t of ['dashboard', 'log', 'products', 'fields', 'calculator', 'reports', 'settings']) {
        await page.evaluate((tab) => document.querySelector(`[data-tab="${tab}"]`).click(), t);
        await page.waitForTimeout(250);
        must(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `no sideways scroll on ${t}`);
      }
      await page.evaluate(() => document.querySelector('[data-tab="log"]').click());
      await page.click('#log-mode-new');
      const rows = await page.evaluate(() => {
        const top = (s) => Math.round(document.querySelector(s).getBoundingClientRect().top);
        return { modes: top('#log-mode-new') === top('#log-mode-history'), save: top('#app-save-btn') === top('#app-save-draft-btn') };
      });
      must(rows.modes && rows.save, 'Log / Past sprays and Save / draft each share one row: ' + JSON.stringify(rows));
      await page.setViewportSize({ width: 400, height: 850 });
    });

    await stage(page, 'Reports CSV download exports logged sprays via real click', async () => {
      await page.evaluate(() => document.querySelector('[data-tab="reports"]').click());
      await page.waitForSelector('#report-csv');
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 10000 }),
        page.click('#report-csv')
      ]);
      const p = await dl.path();
      must(p && fs.existsSync(p), 'CSV download saved');
      const csv = fs.readFileSync(p, 'utf8');
      must(/Date/i.test(csv) && /EPA/i.test(csv) && csv.trim().split(/\r?\n/).length >= 2, 'CSV has header and spray row');
    });

    await stage(page, 'Desktop 1280px renders all 7 tabs in top nav bar with zero overflow', async () => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.waitForTimeout(200);
      const navCheck = await page.evaluate(() => {
        const hdr = document.querySelector('.app-header').getBoundingClientRect();
        const nav = document.querySelector('.tab-nav-wrap').getBoundingClientRect();
        const moreHidden = getComputedStyle(document.getElementById('tab-more')).display === 'none';
        const items = [...document.querySelectorAll('.tab-btn[data-tab], .tab-more-item')];
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          navBelowHeader: Math.abs(nav.top - hdr.bottom) <= 2,
          moreHidden,
          visibleCount: items.filter((el) => el.getBoundingClientRect().width > 0).length
        };
      });
      must(navCheck.overflowX === 0 && navCheck.navBelowHeader && navCheck.moreHidden && navCheck.visibleCount === 7,
        'desktop top nav check: ' + JSON.stringify(navCheck));
      await page.click('.tab-more-item[data-tab="calculator"]');
      await page.waitForSelector('#tab-calculator.active');
      await page.setViewportSize({ width: 400, height: 850 });
    });

    await stage(page, 'Public pages fit a 320px phone', async () => {
      await page.setViewportSize({ width: 320, height: 700 });
      for (const pg of ['start.html', 'how.html', 'inspector.html', 'extension.html']) {
        await page.goto(BASE + pg);
        await page.waitForTimeout(200);
        must(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `no sideways scroll on ${pg}`);
      }
      await page.setViewportSize({ width: 400, height: 850 });
    });

    must(!errors.length, 'page errors: ' + errors.join(' | '));
    console.log('\nSmoke passed.');
  } catch (e) {
    console.log('FAIL');
    console.error(e.message);
    if (errors.length) console.error('page errors:', errors.join(' | '));
    await page.screenshot({ path: path.join(__dirname, 'smoke-failure.png') }).catch(() => {});
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
