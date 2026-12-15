#!/usr/bin/env node
/* Regression checks for Pesticide Logger — run: node tests/compliance.test.js */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const DeadlineUtils = require(path.join(__dirname, '..', 'deadline.js'));

const root = path.join(__dirname, '..');
const { appFiles, appSource } = require(path.join(root, 'tools', 'app-source.js'));
let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log('ok  -', name);
  } catch (e) {
    failed++;
    console.error('FAIL -', name);
    console.error('     ', e.message);
  }
}

const lawsCode = fs.readFileSync(path.join(root, 'state_pesticide_laws.js'), 'utf8');
const ctx = { console };
vm.runInNewContext(lawsCode + '\nthis.STATE_LAWS = STATE_LAWS; this.BASE_RECORD_FIELDS = BASE_RECORD_FIELDS; this.STATE_LAWS_RESEARCH_DATE = STATE_LAWS_RESEARCH_DATE; this.stateLawIsStale = stateLawIsStale;', ctx);
const { STATE_LAWS, BASE_RECORD_FIELDS } = ctx;

const US_STATES = [
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD',
  'MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC',
  'SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'
];

check('all 50 states present', () => {
  assert.strictEqual(Object.keys(STATE_LAWS).length, 50);
  US_STATES.forEach(code => assert.ok(STATE_LAWS[code], `missing ${code}`));
});

check('each state has agency, citation, retention, verification, fields, privateDuty, reviewedAt', () => {
  Object.entries(STATE_LAWS).forEach(([code, law]) => {
    assert.ok(law.agency, `${code} agency`);
    assert.ok(law.citation && law.citation.reference && law.citation.url, `${code} citation`);
    assert.ok(Number(law.retentionYears) >= 1, `${code} retention`);
    assert.ok(['researched', 'partial', 'uncertain'].includes(law.verification), `${code} verification`);
    assert.ok(['required', 'none', 'uncertain'].includes(law.privateDuty), `${code} privateDuty`);
    assert.ok(Array.isArray(law.fields) && law.fields.length >= 5, `${code} fields`);
    assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(law.reviewedAt), `${code} reviewedAt`);
    law.fields.forEach(f => {
      assert.ok(f.name && f.label, `${code} field shape`);
      assert.strictEqual(typeof f.required, 'boolean', `${code}.${f.name} required`);
    });
  });
  assert.strictEqual(ctx.STATE_LAWS_RESEARCH_DATE, '2026-09-24');
});

check('customerCopyDays only set when researched (not invented for all states)', () => {
  const withCopy = Object.entries(STATE_LAWS).filter(([, l]) => l.customerCopyDays != null);
  assert.ok(withCopy.length >= 5 && withCopy.length <= 15, `expected handful of copy duties, got ${withCopy.length}`);
  withCopy.forEach(([code, law]) => {
    assert.ok(Number.isFinite(Number(law.customerCopyDays)), `${code} customerCopyDays numeric`);
  });
  assert.strictEqual(STATE_LAWS.AL.customerCopyDays, null);
  assert.ok(STATE_LAWS.FL.customerCopyDays != null);
});

check('privateDuty enum is encoded; which codes sit in each bucket is tests/state-laws.test.js', () => {
  assert.strictEqual(STATE_LAWS.AL.privateDuty, 'none');
  assert.strictEqual(STATE_LAWS.MS.privateDuty, 'required');
  assert.strictEqual(STATE_LAWS.MS.verification, 'researched');
});

check('BASE_RECORD_FIELDS includes drift + customer copy extras', () => {
  ['boom_height', 'ground_speed', 'buffer_distance', 'inversion_observed', 'sensitive_sites',
    'customer_copy_provided', 'customer_copy_date'].forEach(n => {
    assert.ok(BASE_RECORD_FIELDS.includes(n), `missing ${n}`);
  });
});

check('no Part 110 claims in state notes as active federal requirement', () => {
  Object.entries(STATE_LAWS).forEach(([code, law]) => {
    const blob = `${law.notes || ''} ${law.appliesTo || ''}`.toLowerCase();
    assert.ok(!/must keep.*7 cfr.? ?part.? ?110/.test(blob), `${code} still treats Part 110 as active`);
  });
});

// ---- pure helper logic mirrored from app.js trust rules ----
function hasText(v) { return v != null && String(v).trim() !== ''; }
function productsOk(app, pred) {
  const prods = app.products || [];
  return prods.length > 0 && prods.every(pred);
}
function complianceValuePresent(app, name) {
  switch (name) {
    case 'brand_name': return productsOk(app, p => hasText(p.productName));
    case 'epa_reg_no': return productsOk(app, p => hasText(p.epaRegNo));
    case 'amount_applied': return productsOk(app, p => p.total != null && p.total !== '' && !Number.isNaN(Number(p.total)));
    case 'manufacturer_name': return productsOk(app, p => hasText(p.epaCompany));
    case 'pesticide_formulation': return productsOk(app, p => hasText(p.type));
    case 'state_registration_no': return productsOk(app, p => hasText(p.stateRegNo));
    case 'dilution_rate': return hasText(app.dilution);
    case 'concentration': return hasText(app.concentration);
    case 'application_purpose': return hasText(app.applicationPurpose);
    case 'target_pest': return hasText(app.targetPest);
    case 'rei_hours': return productsOk(app, p => p.reiHours != null && p.reiHours !== '');
    case 'phi_days': return productsOk(app, p => p.phiDays != null && p.phiDays !== '');
    case 'crop_treated': return hasText(app.crop);
    case 'location': return hasText(app.fieldName) || hasText(app.locationNote);
    case 'date': return hasText(app.date);
    case 'applicator_name': return hasText(app.applicatorName);
    case 'customer_copy_provided': return !!app.customerCopyProvided;
    case 'boom_height': return hasText(app.boomHeight);
    default: return false;
  }
}

check('weak satisfiers reject empty manufacturer/formulation/state reg', () => {
  const app = {
    products: [{ productName: 'X', epaRegNo: '1-2', total: 1, epaCompany: '', type: '', stateRegNo: '', reiHours: 12, phiDays: 7 }],
    crop: 'Corn', fieldName: 'A', date: '2026-07-01', applicatorName: 'Pat'
  };
  assert.strictEqual(complianceValuePresent(app, 'manufacturer_name'), false);
  assert.strictEqual(complianceValuePresent(app, 'pesticide_formulation'), false);
  assert.strictEqual(complianceValuePresent(app, 'state_registration_no'), false);
});

check('related fields are not interchangeable aliases', () => {
  const app = {
    products: [{ productName: 'X', epaRegNo: '1', total: 1, rate: 2, reiHours: 12, phiDays: 7 }],
    dilution: '',
    concentration: '',
    targetPest: 'Beetle',
    applicationPurpose: ''
  };
  assert.strictEqual(complianceValuePresent(app, 'dilution_rate'), false, 'rate must not satisfy dilution');
  assert.strictEqual(complianceValuePresent(app, 'concentration'), false, 'dilution must not satisfy concentration');
  assert.strictEqual(complianceValuePresent(app, 'application_purpose'), false, 'pest must not satisfy purpose');
  app.dilution = '1 pt/ac';
  app.concentration = '1%';
  app.applicationPurpose = 'Protective';
  assert.strictEqual(complianceValuePresent(app, 'dilution_rate'), true);
  assert.strictEqual(complianceValuePresent(app, 'concentration'), true);
  assert.strictEqual(complianceValuePresent(app, 'application_purpose'), true);
});

check('missing REI/PHI fails intervalsOk', () => {
  const bad = { products: [{ productName: 'X', epaRegNo: '1', total: 1, reiHours: null, phiDays: 7 }] };
  const good = { products: [{ productName: 'X', epaRegNo: '1', total: 1, reiHours: 12, phiDays: 7 }] };
  const nanish = { products: [{ productName: 'X', epaRegNo: '1', total: 1, reiHours: NaN, phiDays: 7 }] };
  const neg = { products: [{ productName: 'X', epaRegNo: '1', total: 1, reiHours: -1, phiDays: 7 }] };
  const intervalPresent = (v) => v != null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0;
  const intervalsStatus = (app) => {
    const prods = app.products || [];
    if (!prods.length) return { ok: false };
    return {
      ok: !prods.some(p => !intervalPresent(p.reiHours) || !intervalPresent(p.phiDays))
    };
  };
  assert.strictEqual(intervalsStatus(bad).ok, false);
  assert.strictEqual(intervalsStatus(good).ok, true);
  assert.strictEqual(intervalsStatus(nanish).ok, false);
  assert.strictEqual(intervalsStatus(neg).ok, false);
});

check('every state has a recordDeadline unit', () => {
  Object.entries(STATE_LAWS).forEach(([code, law]) => {
    assert.ok(law.recordDeadline && law.recordDeadline.unit, `${code} recordDeadline`);
    assert.ok(['hours', 'calendarDays', 'businessDays', 'sameDay', 'none'].includes(law.recordDeadline.unit),
      `${code} unit ${law.recordDeadline.unit}`);
    if (law.recordDeadline.unit === 'none') {
      assert.strictEqual(law.recordDeadline.count, null, `${code} none has no count`);
      assert.strictEqual(law.recordWithinHours, null, `${code} none has no hour fallback`);
    }
  });
  // Compare via JSON — STATE_LAWS objects live in a vm realm.
  assert.strictEqual(JSON.stringify(STATE_LAWS.FL.recordDeadline),
    JSON.stringify({ count: 2, unit: 'businessDays' }));
  assert.strictEqual(JSON.stringify(STATE_LAWS.MO.recordDeadline),
    JSON.stringify({ count: 3, unit: 'businessDays' }));
  assert.strictEqual(STATE_LAWS.WA.recordDeadline.unit, 'sameDay');
});

function localYmd(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function localYmdH(iso) {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${localYmd(iso)}T${p(d.getHours())}`;
}

check('business-day deadline skips weekends (real deadline.js)', () => {
  // Friday application → 2 business days → Tuesday
  const fri = { date: '2026-07-31', endTime: '16:00' }; // Friday
  const due = DeadlineUtils.computeRecordDueAtFromLaw(STATE_LAWS.FL, fri);
  const d = new Date(due);
  assert.strictEqual(d.getDay(), 2, 'expected Tuesday'); // 0=Sun
  assert.strictEqual(localYmd(due), '2026-08-04');

  // Monday → 3 business days → Thursday (MO)
  const mon = { date: '2026-07-27', endTime: '10:00' };
  const dueMo = DeadlineUtils.computeRecordDueAtFromLaw(STATE_LAWS.MO, mon);
  assert.strictEqual(localYmd(dueMo), '2026-07-30');
});

check('same-day and hours deadlines', () => {
  const app = { date: '2026-07-31', endTime: '09:00' };
  const same = DeadlineUtils.computeRecordDueAtFromLaw(STATE_LAWS.WA, app);
  assert.strictEqual(localYmd(same), '2026-07-31');
  const hourly = DeadlineUtils.computeRecordDueAtFromLaw(
    { recordDeadline: { count: 24, unit: 'hours' }, recordWithinHours: 24 },
    app
  );
  assert.strictEqual(localYmdH(hourly), '2026-08-01T09');
});

check('unit none: a rule with no clock claims no due date; the app prefers the current law', () => {
  const app = { date: '2026-07-31', endTime: '09:00' };
  assert.strictEqual(DeadlineUtils.computeRecordDueAtFromLaw(
    { recordDeadline: { count: null, unit: 'none' }, recordWithinHours: null }, app), null);
  const appJs = appSource();
  assert.ok(appJs.includes('function recordDueFor(a)'));
  assert.ok(!appJs.includes('a.recordDueAt || computeRecordDueAt(a)'), 'stored 24h clocks must not outlive a corrected rule');
  assert.ok(appJs.includes("No state clock — record promptly"));
  assert.ok(appJs.includes('recordDueFor: recordDueFor'));
});

check('privateRecordDeadline replaces the clock for private applicators only', () => {
  const law = {
    recordDeadline: { count: 48, unit: 'hours' }, recordWithinHours: 48,
    privateRecordDeadline: { count: 14, unit: 'calendarDays' }
  };
  const app = { date: '2026-07-01', endTime: '09:00' };
  assert.strictEqual(localYmd(DeadlineUtils.computeRecordDueAtFromLaw(law, app, 'private')), '2026-07-15');
  assert.strictEqual(localYmdH(DeadlineUtils.computeRecordDueAtFromLaw(law, app, 'commercial')), '2026-07-03T09');
  assert.strictEqual(localYmdH(DeadlineUtils.computeRecordDueAtFromLaw(law, app)), '2026-07-03T09');
  const noCommercialClock = { recordDeadline: { count: null, unit: 'none' }, recordWithinHours: null,
    privateRecordDeadline: { count: 14, unit: 'calendarDays' } };
  assert.strictEqual(DeadlineUtils.computeRecordDueAtFromLaw(noCommercialClock, app, 'commercial'), null);
  assert.ok(DeadlineUtils.computeRecordDueAtFromLaw(noCommercialClock, app, 'private'));
  const appJs = appSource();
  assert.ok(appJs.includes('computeRecordDueAtFromLaw(law, app, applicatorClassFor(app))'));
});

check('privateDutyException rides along with a none duty as a warning', () => {
  const law = Object.assign({}, STATE_LAWS.AL, { privateDutyException: 'Class F and H products need records.' });
  const Compliance = require(path.join(root, 'compliance.js'));
  const r = Compliance.evaluateCompliance(
    { date: '2026-07-01', crop: 'corn', fieldName: 'N', applicatorName: 'J', products: [{ productName: 'X', total: 1, reiHours: 12, phiDays: 1 }] },
    { stateLaws: { AL: law }, settings: { state: 'AL', applicatorClass: 'private' }, now: new Date('2026-07-02T00:00:00Z') });
  assert.ok(r.warnings.some(w => w === 'Exception: Class F and H products need records.'));
  const appJs = appSource();
  assert.ok(appJs.includes('id="state-private-exception"'));
});

check('HH:MM:SS application times still produce record deadlines', () => {
  const app = { date: '2026-07-31', endTime: '16:00:00' };
  const due = DeadlineUtils.computeRecordDueAtFromLaw(
    { recordDeadline: { count: 24, unit: 'hours' }, recordWithinHours: 24 },
    app
  );
  assert.ok(due, 'deadline must not be null for HH:MM:SS');
  assert.strictEqual(localYmdH(due), '2026-08-01T16');
});

check('EPA product-name charset allows percent signs and hyphens', () => {
  // Mirrors api/epa.js query allowlist — keep in sync.
  const invalid = /[^\p{L}\p{N}\s®™().,'&+/%-]/u;
  assert.ok(!invalid.test('NEEM OIL 70%'));
  assert.ok(!invalid.test("Joe's Fungicide (SC)"));
  assert.ok(!invalid.test('2,4-D'));
  assert.ok(!invalid.test('Ranger-Pro'));
  assert.ok(!invalid.test('1021-1750'));
  assert.ok(invalid.test('bad<script>'));
});

check('customer copy due only when days encoded; private skipped', () => {
  const app = { date: '2026-07-01' };
  assert.strictEqual(
    DeadlineUtils.computeCustomerCopyDueAtFromLaw(STATE_LAWS.IA, app, 'commercial'),
    null
  );
  const fl = DeadlineUtils.computeCustomerCopyDueAtFromLaw(STATE_LAWS.FL, app, 'commercial');
  assert.ok(fl && fl.startsWith('2026-07-31'));
  assert.strictEqual(
    DeadlineUtils.computeCustomerCopyDueAtFromLaw(STATE_LAWS.FL, app, 'private'),
    null
  );
});

check('privateDuty none means state matrix should not apply to private users', () => {
  assert.strictEqual(STATE_LAWS.AL.privateDuty, 'none');
  const cls = 'private';
  const apply = !(cls === 'private' && STATE_LAWS.AL.privateDuty === 'none');
  assert.strictEqual(apply, false);
});

check('source files advertise v2.9.59 + deadline/license wiring', () => {
  const app = appSource();
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(app.includes('v2.9.59'));
  assert.ok(sw.includes('pesticide-logger-v2.9.59'));
  assert.ok(sw.includes("const LAWS_EDITION = '2026-09-24'"));
  assert.ok(!html.includes('v2.9.59'), 'version stays out of the header and About copy');
  assert.ok(html.includes('class="header-sub">Practical Farm Tools</span>'));
  assert.ok(!/header-sub">[^<]*v\d/.test(html));
  assert.ok(html.includes('id="header-check-update"'), 'Check for app updates lives in Settings');
  assert.ok(html.includes('id="header-update-status"'));
  assert.ok(html.includes('id="map-add-corners"'));
  assert.ok(html.includes('id="map-offline-note"'));
  assert.ok(html.includes('deadline.js'));
  assert.ok(html.includes('license.js'));
  assert.ok(html.includes('farm-scale.js'));
  assert.ok(html.includes('farm-file.js'));
  assert.ok(html.includes('i18n.js'));
  assert.ok(html.includes('units.js'));
  assert.ok(html.includes('mix-calc.js'));
  assert.ok(html.includes('csv-import.js'));
  assert.ok(html.includes('field-map.js'));
  assert.ok(html.includes('epa-rank.js'));
  assert.ok(html.includes('backup-merge.js'));
  assert.ok(html.includes('backup-pack.js'));
  assert.ok(html.includes('spray-window.js'));
  assert.ok(html.includes('store.js'));
  assert.ok(html.includes('compliance.js'));
  assert.ok(html.includes('camera-scan.js'));
  assert.ok(sw.includes('./deadline.js'));
  assert.ok(sw.includes('./license.js'));
  assert.ok(sw.includes('./farm-scale.js'));
  assert.ok(sw.includes('./farm-file.js'));
  assert.ok(sw.includes('./i18n.js'));
  assert.ok(sw.includes('./epa-rank.js'));
  assert.ok(sw.includes('./units.js'));
  assert.ok(sw.includes('./mix-calc.js'));
  assert.ok(sw.includes('./csv-import.js'));
  assert.ok(sw.includes('./field-map.js'));
  assert.ok(sw.includes('./backup-merge.js'));
  assert.ok(sw.includes('./backup-pack.js'));
  assert.ok(sw.includes('./spray-window.js'));
  assert.ok(sw.includes('./store.js'));
  assert.ok(sw.includes('./compliance.js'));
  assert.ok(sw.includes('./camera-scan.js'));
  assert.ok(app.includes('FarmStore.pickDurableFarm'), 'IndexedDB is the durable farm');
  assert.ok(app.includes('writeFarmToIdb'), 'saves write IDB first');
  assert.ok(html.includes('auto-backup-connect'), 'auto backup UI present');
  assert.ok(app.includes('function connectAutoBackup'), 'auto backup wired');
  assert.ok(html.includes('Terms of use, license'), 'in-app legal terms present');
  assert.ok(fs.existsSync(path.join(root, 'TERMS.md')));
  assert.ok(fs.existsSync(path.join(root, 'PRICING.md')));
  assert.ok(app.includes("aria-controls"), 'a11y tabs wired');
  assert.ok(app.includes('DeadlineUtils.computeRecordDueAtFromLaw'));
  assert.ok(app.includes('function downloadStatePack'));
  assert.ok(app.includes('Preserve frozen compliance context'));
  assert.ok(app.includes('report-include-deleted'));
  assert.ok(fs.existsSync(path.join(root, 'icon-192.png')));
  assert.ok(fs.existsSync(path.join(root, 'deadline.js')));
  assert.ok(fs.existsSync(path.join(root, 'license.js')));
  assert.ok(!/(?<!\$)\$\('#app-products \.app-product-row'\)\.(forEach|map)/.test(app));
});

check('Inter is vendored locally for titles and body, not loaded from Google', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(!html.includes('fonts.googleapis.com'), 'no Google Fonts stylesheet');
  assert.ok(!html.includes('fonts.gstatic.com'), 'no Google font files');
  assert.ok(html.includes("font-src 'self'"), 'CSP pins fonts to this origin');
  assert.ok((css.match(/@font-face/g) || []).length >= 3, 'used Inter weights have @font-face');
  assert.ok(css.includes("--font-title: 'Inter'"));
  assert.ok(css.includes("--font-body: 'Inter'"));
  assert.ok(!/font-family:\s*'Outfit'/.test(css), 'Outfit is not a loaded face');
  assert.ok(!html.includes('outfit-latin'), 'Outfit is not preloaded');
  assert.ok(!sw.includes('outfit-latin'), 'Outfit is not app-shell precached');
  assert.ok(css.includes("url('vendor/fonts/inter-latin-400-normal.woff2')"));
  assert.ok(css.includes("url('vendor/fonts/inter-latin-700-normal.woff2')"));
  [
    'inter-latin-400-normal.woff2',
    'inter-latin-600-normal.woff2',
    'inter-latin-700-normal.woff2'
  ].forEach((f) => {
    assert.ok(fs.existsSync(path.join(root, 'vendor', 'fonts', f)), f);
    assert.ok(sw.includes('./vendor/fonts/' + f), f + ' is app-shell precached');
  });
  assert.ok(fs.existsSync(path.join(root, 'vendor', 'fonts', 'OFL-Inter.txt')));
});

check('cab chrome: Home, Spray Log, Products, Fields, and More', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(html.includes('id="tab-more"'), 'More button');
  assert.ok(html.includes('id="tab-more-menu"'), 'More menu');
  assert.ok(html.includes('tab-btn-home'), 'Dashboard is a home icon');
  assert.ok(html.includes('aria-label="Home"'), 'home tab is labeled for assistive tech');
  assert.ok(html.includes('class="tab-nav-wrap"'), 'sticky wrap for menu overlay');
  assert.ok(app.includes('MORE_TABS'), 'overflow destinations stay reachable');
  const primary = html.split('id="tab-more-menu"')[0];
  assert.ok(primary.includes('data-tab="dashboard"') && primary.includes('data-tab="log"')
    && primary.includes('data-tab="products"') && primary.includes('data-tab="fields"'));
  assert.ok(!primary.includes('data-tab="reports"'), 'Reports is not a primary tab');
  assert.ok(!primary.includes('data-tab="calculator"'), 'Tank Mix is not a primary tab');
  ['calculator', 'reports', 'settings'].forEach((tab) => {
    assert.ok(html.includes(`data-tab="${tab}"`), tab + ' remains in More');
  });
  const more = html.split('id="tab-more-menu"')[1];
  assert.ok(!more.includes('data-tab="products"'), 'Products is a primary tab, not More');
  assert.strictEqual(i18n.ES['More'], 'Más');
  assert.strictEqual(i18n.ES['Home'], 'Inicio');
  assert.ok(!html.includes('📍') && !html.includes('🛰'), 'map toolbar does not use emoji');
  assert.ok(html.includes('id="app-open-tank-mix"') && html.includes('data-goto="calculator"'),
    'Tank Mix is a spray-log jump, not a primary tab');
  assert.ok(/id="app-open-tank-mix"[^>]*data-goto="calculator"|data-goto="calculator"[^>]*id="app-open-tank-mix"/.test(html),
    'Tank Mix jump targets the calculator');
  assert.ok(html.includes('id="dash-inspect-packet"') && html.includes('Hand to inspector'),
    'Home Hand to inspector is a primary action');
  assert.ok(app.includes("setInspectorView(true)") && app.includes("dash-inspect-packet"),
    'Hand to inspector opens inspector view');
});

check('cab UX: compact spray log, library-first lists, quieter home, calc copy, map default', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(html.includes('id="log-mode-new"') && html.includes('id="log-mode-history"'));
  assert.ok(html.includes('id="log-new-pane"') && html.includes('id="log-history-pane"'));
  assert.ok(html.includes('Show extra boxes'));
  assert.ok(!html.includes('Show recommended extras'));
  assert.ok(html.includes('data-log-section="applicator"'), 'cab Who split: applicator is core');
  assert.ok(html.includes('data-jump-section="who">Customer / business</button>'));
  assert.ok(html.includes('Extra boxes stay under More for the record.'));
  const logTab = html.split('id="tab-log"')[1].split('id="tab-calculator"')[0];
  const scanAt = logTab.indexOf('id="app-scan-label-btn"');
  const productsAt = logTab.indexOf('data-log-section="products"');
  const toolbarAt = logTab.indexOf('class="cab-toolbar"');
  assert.ok(scanAt > productsAt && productsAt > toolbarAt, 'Scan label sits in the products fieldset, not the five-button row');
  assert.ok(html.includes('Type a name or EPA # from your library. Scan label is optional.'));
  assert.ok(/id="app-open-tank-mix"[^>]*class="text-btn"|class="text-btn"[^>]*id="app-open-tank-mix"/.test(html),
    'Tank Mix is a text jump, not a primary cab button');
  assert.ok(app.includes('function setLogMode') && app.includes('function updateLogSectionCollapse'));
  assert.ok(app.includes('log-section-parked') || html.includes('log-section-parked') ||
    fs.readFileSync(path.join(root, 'styles.css'), 'utf8').includes('.log-section-parked'));
  const products = html.split('id="tab-products"')[1].split('id="tab-fields"')[0];
  assert.ok(products.includes('id="products-mode-library"') && products.includes('id="products-library-pane"'));
  assert.ok(products.includes('id="products-add-pane" hidden') && products.includes('id="products-epa-pane" hidden'));
  assert.ok(products.indexOf('id="products-library-pane"') < products.indexOf('id="products-add-pane"'));
  assert.ok(products.indexOf('id="products-add-pane"') < products.indexOf('id="products-epa-pane"'));
  assert.ok(products.indexOf('Product library') < products.indexOf('id="product-form-title"'));
  assert.ok(products.indexOf('id="product-form-title"') < products.indexOf('Official EPA product lookup'));
  const fields = html.split('id="tab-fields"')[1].split('id="tab-reports"')[0];
  assert.ok(fields.includes('id="fields-mode-list"') && fields.includes('id="fields-list-pane"'));
  assert.ok(fields.includes('id="fields-add-pane" hidden') && fields.includes('id="fields-map-pane" hidden'));
  assert.ok(fields.indexOf('id="fields-list-pane"') < fields.indexOf('id="fields-add-pane"'));
  assert.ok(fields.indexOf('id="fields-add-pane"') < fields.indexOf('id="fields-map-pane"'));
  assert.ok(app.includes('function setProductsMode') && app.includes('function setFieldsMode'));
  assert.ok(app.includes('data-list-mode="add"'), 'first-run Add a field/product opens the add pane');
  assert.ok(html.includes('id="stat-products-card"'));
  assert.ok(app.includes('function isQuietHome') && app.includes('shouldQuietHome'));
  assert.ok(app.includes('summaryEl.hidden = quiet') && app.includes('citeEl.hidden = quiet'),
    'quiet Home parks the long state paragraph');
  assert.ok(html.includes('id="settings-download-backup"'), 'Settings Data is the quiet download place');
  assert.ok(!html.includes('id="header-language"'), 'header language picker is gone');
  assert.ok(!app.includes("APP_VERSION + ')'") && !app.includes("' (' + APP_VERSION"),
    'update status does not show a version number');
  assert.ok(html.includes('id="calc-copy-to-log"'));
  assert.ok(app.includes('function copyCalcOntoLog'));
  assert.ok(app.includes('Add those products to your library before copying onto the spray log'),
    'calc copy never invents a product');
  assert.ok(!/id="map-add-corners"[^>]*aria-pressed="true"/.test(html), 'Add corners does not start pressed');
  assert.ok(!/id="field-map"[^>]*class="map-adding"/.test(html), 'map does not start in add-corners mode');
  assert.ok(app.includes('addingCorners = mappedRings().length === 0'));
  assert.strictEqual(i18n.ES['Log this spray'], 'Registrar esta aspersión');
  assert.strictEqual(i18n.FR['Check for updates'], 'Rechercher des mises à jour');
  assert.ok(app.includes("const APP_VERSION = 'v2.9.59'"));
  assert.ok(!html.includes('v2.9.59'));
});

check('ship-ready: EPA host honesty, install timing, checkout note', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(app.includes('EPA lookup works in the online app, not in a USB or saved copy'), 'HTML/404 from /api/epa is not a JSON parse fail');
  assert.ok(app.includes('JSON.parse(text)'), 'EPA body is parsed as JSON only when it is JSON');
  assert.ok(!html.includes('GitHub Pages'), 'no hosting jargon in grower copy');
  assert.ok(html.includes('id="license-checkout-note"') && html.includes('id="lock-checkout-note"'));
  assert.ok(app.includes("'license-checkout-note', 'lock-checkout-note'"), 'checkout notes hide when BUY_URL is set');
  assert.ok(app.includes("if (typeof isEmptyHome === 'function' ? isEmptyHome() : false)"),
    'install banner yields to empty first-run home');
  assert.ok(html.includes('Until checkout is live, email practicalfarmtools@gmail.com'));
  assert.ok(!html.includes('This build has no in-app store.'));
  assert.ok(!html.includes('no cost'), 'paid product must not say no cost');
  assert.strictEqual(i18n.ES['Inspector packet'], 'Paquete de inspector');
  assert.strictEqual(i18n.FR['Open citation'], 'Ouvrir la citation');
  assert.notStrictEqual(
    i18n.t('pt-BR', 'EPA lookup works in the online app, not in a USB or saved copy. Type the EPA number from the jug or Scan label. The label is the law.'),
    'EPA lookup works in the online app, not in a USB or saved copy. Type the EPA number from the jug or Scan label. The label is the law.'
  );
});

check('empty first-run home hides zeros until a field or log exists', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const app = appSource();
  const i18n = require(path.join(root, 'i18n.js'));
  const first = html.indexOf('id="dash-first-run"');
  const working = html.indexOf('id="dash-working"');
  const spray = html.indexOf('id="spray-window-card"');
  const rei = html.indexOf('id="rei-list"');
  const closeWorking = html.indexOf('</div>\n  </section>', working);
  assert.ok(first > 0 && working > first, 'first-run card sits above the working dashboard');
  assert.ok(spray > working && rei > spray && rei < closeWorking, 'stats, windows, and REI live inside dash-working');
  assert.ok(html.includes('id="dash-first-run" hidden'), 'first-run starts hidden until render');
  assert.ok(html.includes("Welcome. Let’s log."), 'setup title');
  assert.ok(html.includes('id="dash-setup-steps"'), 'setup steps host');
  const FarmStore = require(path.join(root, 'store.js'));
  const empty = FarmStore.defaultData();
  assert.strictEqual(FarmStore.isEmptyHome(empty), true);
  empty.products = [{ id: 'p' }];
  assert.strictEqual(FarmStore.isEmptyHome(empty), true, 'products alone are not a farm yet');
  empty.fields = [{ id: 'f' }];
  assert.strictEqual(FarmStore.isEmptyHome(empty), false);
  assert.ok(app.includes('FarmStore.isEmptyHome'));
  assert.ok(app.includes('FarmStore.firstRunSteps'));
  assert.ok(app.includes('FarmStore.stillFirstRun'));
  assert.ok(app.includes("$('#dash-working').hidden = empty"));
  assert.ok(app.includes("$('#dash-first-run').hidden = !empty"));
  const steps = FarmStore.firstRunSteps({
    settings: { farmName: 'Oak', state: 'IA' },
    fields: [],
    products: [],
    applications: []
  });
  assert.ok(html.includes('id="first-run-farm"'), 'farm form lives on Home, not a modal');
  assert.ok(!html.includes('id="onboarding-dialog"'), 'welcome modal removed');
  assert.ok(!html.includes('id="setup-banner"'), 'duplicate settings banner removed');
  assert.ok(app.includes('function initFirstRun'));
  assert.ok(!app.includes('function initOnboarding'));
  assert.strictEqual(steps[0].goto, 'first-run');
  assert.strictEqual(i18n.ES['Done'], 'Listo');
  assert.strictEqual(i18n.ES['Save farm'], 'Guardar granja');
  assert.strictEqual(i18n.t('es', 'Settings saved'), 'Configuración guardada');
  assert.strictEqual(i18n.t('en', 'Settings saved'), 'Settings saved');
  assert.strictEqual(i18n.t('fr', 'Save farm'), 'Enregistrer l’exploitation');
  assert.strictEqual(i18n.t('pt-BR', 'Save farm'), 'Salvar fazenda');
});

check('v2.7 features wired: forecast, photos, barcode, posting, import, i18n', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(app.includes('SprayWindow.scoreSprayHour'), 'forecast scoring');
  assert.ok(app.includes('function fetchSprayForecast'), 'forecast fetch');
  assert.ok(html.includes('spray-window-card'), 'forecast card');
  assert.ok(html.includes('id="forecast-strip"'), 'all-fields planning strip');
  assert.ok(html.includes('id="forecast-hours"'), '12-hour chips after a field tap');
  assert.ok(html.includes('id="forecast-howto"'), 'how-to-read disclosure');
  assert.ok(html.includes('Today’s spray windows'), 'glance title');
  assert.ok(app.includes('SprayWindow.getCached'), 'per-field cache isolation');
  assert.ok(app.includes('forecastByField'), 'per-field forecast store');
  assert.ok(app.includes('SprayWindow.DEVICE_KEY'), 'GPS is not a destination field');
  assert.ok(!app.includes('This device (not a field)'), 'GPS is not on the planning list');
  assert.ok(!html.includes('My location (GPS)'), 'planning default is not GPS');
  assert.ok(fs.existsSync(path.join(root, 'spray-window.js')));
  const sprayWindow = fs.readFileSync(path.join(root, 'spray-window.js'), 'utf8');
  assert.ok(sprayWindow.includes('function glanceStatus'), 'Go / Wait / No glance');
  assert.ok(app.includes('function syncWeatherPinButton'), 'pin button hidden when a shape exists');
  assert.ok(app.includes('function capturePhotoInto'), 'photo capture');
  assert.ok(app.includes('function sweepOrphanPhotos'), 'photo sweep');
  assert.ok(app.includes('function scanJugIntoMix'), 'barcode jug scan');
  assert.ok(app.includes("addEventListener('click', scanJugIntoMix)"), 'Scan barcode uses the named entry point');
  assert.ok(!/\n  function mergeHistory\(/.test(app), 'gather merge lives in farm-file.js');
  assert.ok(!/\n  function newerRecord\(/.test(app), 'newer-record lives in farm-file.js');
  assert.ok(app.includes('function printReiPosting'), 'posting sheet');
  assert.ok(app.includes('NO ENTRE'), 'bilingual posting');
  assert.ok(app.includes('function checkReminders'), 'reminders');
  assert.ok(app.includes('function printCertifierPacket'), 'certifier packet');
  assert.ok(fs.existsSync(path.join(root, 'csv-import.js')));
  const csvImport = fs.readFileSync(path.join(root, 'csv-import.js'), 'utf8');
  assert.ok(csvImport.includes('function parseCsv'), 'csv parser lives in csv-import.js');
  assert.ok(app.includes('CsvImport.parseCsv'), 'shell parses through CsvImport');
  assert.ok(app.includes('function runCsvImport'), 'csv import run');
  assert.ok(app.includes('CsvImport.importRows'), 'rows become drafts in the module');
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(Object.keys(i18n.ES).length >= 180, 'spanish dictionary size');
  assert.ok(Object.keys(i18n.FR).length >= 180, 'french dictionary size');
  assert.ok(Object.keys(i18n.PT_BR).length >= 180, 'pt-BR dictionary size');
  assert.strictEqual(i18n.ES['Spray Log'], 'Registro');
  assert.strictEqual(i18n.FR['Spray Log'], 'Registre');
  assert.strictEqual(i18n.PT_BR['Spray Log'], 'Registro');
  ['function printReiPosting', 'function capturePhotoInto', 'function checkReminders', 'function runCsvImport']
    .forEach(fn => assert.ok(app.indexOf(fn) > 0, fn));
});

check('OCR label scanning wired: parser, lazy loader, both entry points, hardened CSP', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'label-ocr.js')));
  assert.ok(html.includes('label-ocr.js'), 'loaded in the page');
  assert.ok(sw.includes('./label-ocr.js'), 'precached like the other small shared modules');
  // The vendored OCR engine is deliberately NOT app-shell-precached — it's
  // multi-megabyte and only needed by the handful of users who scan a label.
  assert.ok(!sw.includes('vendor/tesseract'), 'Tesseract assets stay lazy-loaded, not precached');
  assert.ok(fs.existsSync(path.join(root, 'vendor', 'tesseract', 'tesseract.min.js')));
  assert.ok(fs.existsSync(path.join(root, 'vendor', 'tesseract', 'worker.min.js')));
  assert.ok(fs.existsSync(path.join(root, 'vendor', 'tesseract', 'eng.traineddata.gz')));
  // All three WASM capability tiers must be present — vendoring only one
  // causes a hard failure on any device that resolves to a different tier.
  ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']
    .forEach(f => assert.ok(fs.existsSync(path.join(root, 'vendor', 'tesseract', f)), f));
  assert.ok(app.includes('function captureAndReadLabel'), 'capture+recognize pipeline');
  assert.ok(app.includes('function scanProductLabel'), 'product-form entry point');
  assert.ok(app.includes('function scanQuickAddProductLabel'), 'cab quick-add entry point');
  assert.ok(app.includes('function scanJugPhoto'), 'cab still-photo uses OCR then barcode');
  assert.ok(app.includes('function enhanceLabelImage'), 'label photos are scaled and contrasted for OCR');
  assert.ok(app.includes('function resolveJugScan'), 'jug scan goes through a review path, not a silent first hit');
  assert.ok(app.includes('CameraScan.resolveJugFacts'), 'library match vs EPA lookup is decided in camera-scan.js');
  assert.ok(app.includes('function initCameraCapture'), 'camera init wires iPhone + Android paths');
  assert.ok(app.includes('function prefetchScanEngines'), 'OCR/ZXing engines prefetch in the background');
  assert.ok(app.includes("dlg.addEventListener('close', stopScanStream)"), 'live barcode camera stops on any dialog close');
  assert.ok(app.includes('function liveBarcodeSupported'), 'live vs still-photo barcode split');
  assert.ok(app.includes('CameraScan.liveBarcodeSupported'), 'live vs still-photo uses CameraScan');
  assert.ok(html.includes('id="scan-label-btn"'), 'product-form button present');
  assert.ok(html.includes('id="scan-label-input"'), 'Scan label uses an in-page file input (iOS gesture)');
  assert.ok(html.includes('id="qp-scan-label-btn"'), 'quick-add dialog button present');
  assert.ok(html.includes('id="qp-scan-label-input"'), 'quick-add Scan label uses an in-page file input');
  assert.ok(html.includes('id="app-scan-label-btn"') && html.includes('id="app-scan-label-input"'),
    'cab mix Scan label is an in-page file input');
  assert.ok(app.includes("'app-scan-label-input'"), 'initCameraCapture checks the mix Scan label input');
  assert.ok(html.includes('id="app-scan-jug-photo"') && html.includes('id="app-scan-jug-input"'),
    'Scan barcode has a still-photo path for iPhone');
  assert.ok(html.includes('id="prod-scan-barcode-photo"'), 'product barcode has a still-photo path');
  assert.ok(fs.existsSync(path.join(root, 'vendor', 'zxing', 'zxing.min.js')), 'ZXing still-photo decoder vendored');
  assert.ok(!sw.includes('vendor/zxing'), 'ZXing stays lazy-loaded, not precached');
  // Never a silent write: the reg # always goes through a real EPA lookup
  // before it reaches a saved record.
  assert.ok(/\$\('#prod-epa'\)\.value = facts\.epaRegNo;\s*await lookupProductFormEpa\(\);/.test(app) &&
    /\$\('#qp-epa'\)\.value = facts\.epaRegNo;\s*await lookupQuickAddEpa\(/.test(app),
    'OCR reg # is verified via the real EPA API, never trusted directly');
  // CSP required for the vendored worker + WASM engine.
  assert.ok(html.includes("worker-src 'self' blob:"), 'worker-src allows the Tesseract worker');
  assert.ok(html.includes("'wasm-unsafe-eval'"), 'wasm-unsafe-eval allows WASM compilation');
  assert.ok(html.includes('img-src') && html.includes('blob:'), 'img-src allows blob: for canvas-based capture');
  assert.ok(html.includes("font-src 'self'"), 'fonts are same-origin, not Google');
  // Shared worker must forward progress to the *current* scan's callback.
  assert.ok(app.includes('ocrProgressHandler'), 'OCR progress logger is mutable across scans');
  assert.ok(!app.includes('function statusLabel'), 'dead statusLabel() removed');
});

check('cab scan / EPA ranking / mix chrome: whole-word ranker, state rules, add-to-mix', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const epa = fs.readFileSync(path.join(root, 'api/epa.js'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'epa-rank.js')));
  assert.ok(epa.includes('rankEpaResults'), 'proxy ranks before the 25 cap');
  assert.ok(epa.includes('fallbackQueries'), 'proxy retries brand token when consecutive PPLS is empty');
  assert.ok(app.includes('EpaRank.rankEpaResults'), 'client re-ranks and joins library hits');
  assert.ok(!app.includes('EpaRank.fallbackQueries'), 'the proxy owns the brand-token retry; the client asks once');
  assert.ok(app.includes('EpaRank.normalizeRegQuery'), 'client sends the bare PPLS number');
  assert.ok(html.includes('id="epa-search-hint"'), 'name-search hint is in the page');
  assert.ok(html.includes('Whole-word names are listed first'));
  const productsFieldset = html.match(/<fieldset data-log-section="products">[\s\S]*?<\/fieldset>/);
  assert.ok(productsFieldset, 'products fieldset present');
  const mixLegend = productsFieldset[0].match(/<legend[\s\S]*?<\/legend>/);
  assert.ok(mixLegend && !mixLegend[0].includes('req-brand_name'),
    'mix STATE tags are not piled on the legend');
  assert.ok(html.includes('id="app-mix-state-req"'), 'one mix requirement line');
  assert.ok(html.includes('id="app-open-state-rules"') && html.includes('data-scroll-to="state-info-card"'),
    'spray log jumps to state rules');
  const farmAt = html.indexOf('Farm &amp; applicator');
  const stateAt = html.indexOf('id="state-info-card"');
  const crewAt = html.indexOf('id="crew-card"');
  assert.ok(farmAt >= 0 && stateAt > farmAt && crewAt > stateAt,
    'state rules sit after Farm & applicator and before Crew');
  assert.ok(html.includes('+ Add another product to this mix'));
  assert.ok(html.includes('Choose from library') || app.includes('Choose from library'));
  assert.ok(app.includes("value=\"__custom__\""), 'calculator custom name is opt-in');
  assert.ok(html.includes('id="app-scan-label-btn"') && html.includes('Scan barcode'));
});

check('mix-calc, csv-import, and field-map are extracted modules the shell calls', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'mix-calc.js')));
  assert.ok(fs.existsSync(path.join(root, 'csv-import.js')));
  assert.ok(fs.existsSync(path.join(root, 'field-map.js')));
  assert.ok(html.includes('mix-calc.js') && sw.includes('./mix-calc.js'));
  assert.ok(html.includes('csv-import.js') && sw.includes('./csv-import.js'));
  assert.ok(html.includes('field-map.js') && sw.includes('./field-map.js'));
  assert.ok(app.includes('MixCalc.jobSpray') && app.includes('MixCalc.productAmounts'));
  assert.ok(app.includes('MixCalc.snapshotMixProduct') && app.includes('MixCalc.maxOrNull'));
  assert.ok(app.includes('FieldMap.ringAreaSqm') && app.includes('FieldMap.ringPerimeterM'));
  assert.ok(app.includes('CsvImport.importRows'));
  assert.ok(app.includes('EpaRank.epaAiText'));
  assert.ok(!app.includes('function parseCsv'), 'CSV parser is not still inline in the shell');
  assert.ok(!app.includes('function epaAiText'), 'EPA AI join is not still inline in the shell');
  assert.ok(!app.includes('function maxOrNull'), 'mix max is not still inline in the shell');
  assert.ok(!app.includes('const SQM_PER_ACRE = 4046'), 'field acre constant is not still inline');
});

check('code-pile hardening: trial merge, lock refresh, hidden Buy, interval fallback', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(fs.existsSync(path.join(root, 'backup-merge.js')));
  assert.ok(app.includes('BackupMerge.mergeMeta'), 'merge restore uses conservative trial/license meta');
  assert.ok(app.includes('BackupMerge.mergeMetaReplace'), 'replace restore cannot mint a new trial');
  assert.ok(app.includes("document.addEventListener('visibilitychange'"), 'trial lock refreshes on tab focus');
  assert.ok(/refreshLicenseState\(\)/.test(app.split('setInterval')[1] || ''), 'trial lock refreshes on the 60s timer');
  assert.ok(/const BUY_URL = ['"]['"]/.test(app), 'Buy URL is empty until checkout exists');
  assert.ok(app.includes("const el = $('#' + id)"), 'Buy hide uses #id, not a tag named license-buy');
  assert.ok(html.includes('id="license-buy"') && html.includes('id="lock-buy"'), 'Buy button ids stay in the DOM');
  assert.ok(app.includes('This build cannot check license keys yet.'), 'unconfigured-key copy does not claim the trial still works on the lock screen');
  const compliance = fs.readFileSync(path.join(root, 'compliance.js'), 'utf8');
  assert.ok(app.includes('Compliance.reiExpiry') && app.includes('Compliance.phiDate'),
    'dashboard REI/PHI use Compliance, which falls back to the mix max');
  assert.ok(compliance.includes('function effectiveIntervalValue'), 'mix-max fallback lives in compliance.js');
  assert.strictEqual(require(path.join(root, 'compliance.js')).effectiveIntervalValue(
    { products: [{ reiHours: 4 }, { reiHours: 24 }] }, 'reiHours'
  ), 24);
  assert.ok(/if \(!EpaRank\.isEpaRegQuery\(product\.epaRegNo\)\) \{\s*skipped\+\+/.test(app), 'library verify skips invalid EPA numbers');
  assert.ok(app.includes('EpaRank.resultMatchesReg(r, product.epaRegNo)'), 'library verify only accepts an answer about that number');
});

check('effectiveIntervalValue falls back to the mix max when the record top-level is empty', () => {
  const effectiveIntervalValue = require(path.join(root, 'compliance.js')).effectiveIntervalValue;
  assert.strictEqual(effectiveIntervalValue({ reiHours: 12 }, 'reiHours'), 12);
  assert.strictEqual(effectiveIntervalValue({ products: [{ reiHours: 4 }, { reiHours: 24 }] }, 'reiHours'), 24);
  assert.strictEqual(effectiveIntervalValue({ reiHours: '', products: [{ reiHours: 8 }] }, 'reiHours'), 8);
  assert.strictEqual(effectiveIntervalValue({ phiDays: null, products: [{ phiDays: 0 }, { phiDays: 7 }] }, 'phiDays'), 7);
  assert.strictEqual(effectiveIntervalValue({}, 'reiHours'), null);
});

check('audit hardening: EPA proxy + interval/deadline correctness', () => {
  const app = appSource();
  const compliance = fs.readFileSync(path.join(root, 'compliance.js'), 'utf8');
  const camera = fs.readFileSync(path.join(root, 'camera-scan.js'), 'utf8');
  const epa = fs.readFileSync(path.join(root, 'api/epa.js'), 'utf8') + fs.readFileSync(path.join(root, 'api/_lib.js'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const deadline = fs.readFileSync(path.join(root, 'deadline.js'), 'utf8');
  assert.ok(epa.includes('%'), 'product-name search allows percent');
  assert.ok(epa.includes("&+/%-]"), 'hyphen is last in the charset so 2,4-D is not a regex range');
  assert.ok(epa.includes('upstream.status === 404'), 'EPA 404 returns empty results, not 502');
  assert.ok(app.includes('GAP_MS') || app.includes('2100'), 'library verify throttles under rate limit');
  assert.ok(compliance.includes('function intervalHoursPresent'), 'REI/PHI require finite non-negative values');
  assert.ok(compliance.includes("'23:59'"), 'REI countdown defaults to end-of-day, not noon');
  assert.ok(deadline.includes('normalizeClockTime'), 'HH:MM:SS times normalize before parsing');
  assert.ok(camera.includes('data:image\\/jpeg'), 'photo allowlist is JPEG-only');
  assert.ok(app.includes('epaSearchSeq'), 'EPA search results ignore stale responses');
  assert.ok(!css.includes('.log-shape-controls'), 'unused .log-shape-controls CSS removed');
});

check('paid-only: user-facing copy does not call the product free', () => {
  const files = [
    'index.html', ...appFiles(), 'manifest.json', 'README.md', 'PRICING.md', 'TERMS.md',
    'start.html', 'how.html', 'start.js', 'i18n.js', 'inspector.html', 'extension.html'
  ];
  files.forEach(name => {
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(!/\bfree trial\b/i.test(text), `${name} still says "free trial"`);
    assert.ok(!/\bfree tier\b/i.test(text), `${name} still says "free tier"`);
    assert.ok(!/\bno cost\b/i.test(text), `${name} still says "no cost"`);
  });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.ok(!/^Free\b/i.test(manifest.description || ''), 'PWA description must not start with Free');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!/\bYou get a free\b/i.test(html), 'onboarding must not say free');
});

check('user-facing copy does not display an app sale price', () => {
  const files = ['index.html', ...appFiles(), 'i18n.js', 'README.md', 'PRICING.md', 'TERMS.md', 'license.js'];
  files.forEach(name => {
    const text = fs.readFileSync(path.join(root, name), 'utf8');
    assert.ok(!text.includes('$29'), `${name} still names $29`);
    assert.ok(!text.includes('$79'), `${name} still names $79`);
    assert.ok(!/29\/year/.test(text), `${name} still names 29/year`);
  });
});

check('paid-only: whole app is gated by license/trial, no per-feature Pro gate', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  // The old per-feature upsell pattern must be fully removed, not half-migrated.
  assert.ok(!app.includes('function requirePro'), 'requirePro() removed');
  assert.ok(!app.includes('requirePro('), 'no requirePro() call sites remain');
  assert.ok(!html.includes('upgrade-dialog'), 'per-feature upgrade dialog removed');
  // After trial a single check keeps the app shell up and blocks only new
  // spray logging. The lock-screen markup stays for key paste / tests.
  assert.ok(app.includes('function applyLicenseGate'), 'applyLicenseGate exists');
  assert.ok(app.includes('function isPro'), 'isPro exists');
  assert.ok(app.includes('function canLogNewSpray'), 'new sprays are gated separately from review');
  assert.ok(html.includes('id="app-shell"'), 'app-shell wrapper exists');
  assert.ok(html.includes('id="license-lock-screen"'), 'lock screen exists');
  assert.ok(html.includes('id="license-lapse-banner"'), 'lapse banner keeps review in the shell');
  assert.ok(app.includes('if (shell) shell.hidden = false'), 'expired trial does not hide the logger');
  assert.ok(!/shell\.hidden = !isPro\(\)/.test(app), 'gate no longer hides the whole shell');
  assert.ok(html.includes('id="lock-key-input"') && html.includes('id="lock-activate"'),
    'lock screen can activate a key without navigating elsewhere');
  assert.ok(html.includes('id="lock-records"') && html.includes('id="lock-download-backup"'),
    'lapsed license still lets the grower review and export spray logs');
  assert.ok(html.includes('id="log-show-prior-years"'), 'every farm size can review prior years');
  assert.ok(!/async function refreshLicenseState[\s\S]{0,2500}clearAllData/.test(app),
    'license refresh does not wipe records');
  assert.ok(!/function applyLicenseGate[\s\S]{0,1200}clearAllData/.test(app),
    'license gate does not wipe records');
  assert.ok(app.includes('function renderLockRecords'), 'lock screen renders existing logs');
  assert.ok(app.includes('FarmScale.adoptForecastFromMeta'), 'outlook hours leave farm JSON before the next save');
  assert.ok(app.includes('dropForecast'), 'deleted fields do not leave forecast rows behind');
  assert.ok(app.includes('buildBackupObject'), 'backups pack farm JSON plus photos');
  assert.ok(app.includes('FarmStore.FARM_IDB_KEY'), 'erase all deletes the durable farm key');
  assert.ok(!app.includes('not part of JSON backups'), 'photo copy no longer claims backups omit photos');
  // Every feature works the same regardless of trial vs. paid key — no
  // separate "Pro" bucket left to gate any one of them differently.
  ['function onAppSubmit', 'function downloadCsv', 'function printReport',
    'function downloadBackup', 'function restoreBackup', 'function deleteApp',
    'function restoreApp', 'function runCalc', 'function fetchWeather',
    'function scanJugIntoMix', 'function fetchSprayForecast',
    'function printCertifierPacket', 'function downloadStatePack',
    'function downloadInspectPacket', 'function printReiBoard'].forEach(fn => {
    assert.ok(app.indexOf(fn) > 0, fn + ' exists');
  });
});

check('gather, inspector packet, crew, and kiosk stay optional and editable', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const farmFile = fs.readFileSync(path.join(root, 'farm-file.js'), 'utf8');
  assert.ok(html.includes('id="gather-dialog"'), 'gather receipt dialog');
  assert.ok(html.includes('id="inspector-bar"'), 'inspector view bar');
  assert.ok(html.includes('id="report-inspect-html"'), 'inspector HTML export');
  assert.ok(html.includes('id="dash-rei-board"'), 'REI board on Home');
  assert.ok(html.includes('id="crew-card"'), 'optional crew');
  assert.ok(html.includes('list="crew-applicator-list"'), 'applicator stays a text field with suggestions');
  assert.ok(html.includes('You can still type any name'), 'crew is not a locked picker');
  assert.ok(html.includes('does not freeze or lock any spray records'), 'kiosk copy');
  assert.ok(html.includes('snapshot'), 'inspector packet is a snapshot');
  assert.ok(app.includes('FarmFile.mergeInto'), 'gather uses farm-file merge');
  assert.ok(app.includes('FarmFile.stampOnSave'), 'device stamp on save');
  assert.ok(/function collectAppFromForm[\s\S]*FarmFile\.stampOnSave[\s\S]*return app/.test(app),
    'stampOnSave runs before collectAppFromForm returns');
  assert.ok(app.includes('function todayISO'), 'spray dates use the local calendar day');
  assert.ok(app.includes('function persistFarmThenReload'), 'replace-restore waits for IndexedDB before reload');
  assert.ok(/tx\.oncomplete = \(\) => resolve\(true\)/.test(app), 'IDB farm put waits for transaction complete');
  assert.ok(app.includes('function clonePhotoIds'), 'duplicate last clones photo blobs');
  assert.ok(/async function duplicateLastSpray[\s\S]*clonePhotoIds/.test(app),
    'duplicate last does not share photoIds with the source spray');
  assert.ok(html.includes('Save this spray'), 'save button does not claim legal completeness');
  assert.ok(app.includes("tr('Update this spray')") || app.includes('Update this spray'));
  assert.ok(!html.includes('Save — required boxes filled'));
  assert.ok(!html.includes('complete record') && !/id="app-save-btn"[^>]*>[^<]*complete/i.test(html));
  assert.ok(!/\$\('#app-customer'\)\.value = s\.farmName/.test(app),
    'customer field is not prefilled with the farm name');
  assert.ok(app.includes('operational fallback — confirm with your agency'),
    '24-hour record deadline is labeled as an operational fallback');
  assert.ok(/function renderLockRecords[\s\S]{0,500}deletedAt/.test(app),
    'lock record list hides soft-deleted sprays');
  assert.ok(app.includes('boot cache is a stub, not the book'),
    'storage usage reports farm records, not the localStorage stub');
  assert.ok(app.includes('Keep both'), 'join defaults to keep both');
  assert.ok(farmFile.includes('the live log stays editable') || farmFile.includes('live log can still be edited') || farmFile.includes('still be edited'));
  assert.ok(!app.includes('Object.freeze'), 'records are not frozen');
});

check('lane-edge takes: mix label link, optional duration, last spray, customer memory, backup nudge', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(html.includes('id="app-mix-order-hint"'));
  assert.ok(html.includes('Follow the label for W-A-L-E'));
  assert.ok(app.includes('function numberMixRows') && app.includes('function syncMixRowLabelLink'));
  assert.ok(app.includes('safeUrl(p.epaLabelUrl)'), 'mix-row label uses the library URL, not an invented match');
  assert.ok(!/syncMixRowLabelLink[\s\S]{0,400}reiHours/.test(app.split('function syncMixRowLabelLink')[1].slice(0, 500)),
    'clicking Official label does not fill REI');
  assert.ok(html.includes('id="app-show-duration"') && html.includes('id="app-duration-hint"'));
  assert.ok(!/id="app-show-duration"[^>]*checked/.test(html), 'duration stays off until asked');
  assert.ok(app.includes("SHOW_DURATION_KEY = 'pesticide-logger.showDuration'"));
  assert.ok(app.includes('function applyDurationVisibility'));
  assert.ok(app.includes('never a ticking timer'));
  assert.ok(!/setInterval\([^)]*duration|setInterval\([^)]*Duration/.test(app));
  assert.ok(html.includes('list="customer-name-list"') && html.includes('id="customer-name-list"'));
  assert.ok(app.includes('function fillCustomerDatalist'));
  assert.ok(app.includes('function fieldLastSprayHtml'));
  assert.ok(app.includes('<th>Last spray</th>'));
  assert.ok(app.includes('function nudgeShopBackup'));
  assert.ok(app.includes("Download a backup when you’re back in the shop."));
  assert.ok(app.includes('if (idx < 0 && backupDue())'));
  const submit = app.split('function onAppSubmit')[1].split('function resetAppForm')[0];
  assert.ok(submit.includes('renderFields()') && submit.includes('fillCustomerDatalist()'),
    'save refreshes last-spray and customer memory');
  const showTab = app.split('function showTab')[1].split('function toggleMoreMenu')[0] ||
    app.split('function showTab')[1].split('$$(\'.tab-btn')[0];
  assert.ok(/name === 'fields'[\s\S]{0,80}renderFields\(\)/.test(showTab),
    'Fields last-spray refreshes when the tab opens');
  const crewFill = app.split('function fillCrewDatalist')[1].split('function fillCustomerDatalist')[0];
  assert.ok(crewFill.includes('if (list)') && !crewFill.includes('if (!list) return'),
    'missing crew datalist does not skip customer memory');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(/\.apr-order \{[\s\S]*?color: var\(--text-muted\)/.test(css),
    'mix order numbers use the existing muted token');
  assert.strictEqual(i18n.ES['Show duration'], 'Mostrar duración');
  assert.strictEqual(i18n.FR['Official label ↗'], 'Étiquette officielle ↗');
});

check('Celsius echo and tank-mix metric are display-only; records stay US', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  assert.ok(html.includes('id="app-temp-c"'), 'Celsius echo under the °F field');
  assert.ok(html.includes('Temperature (°F)'), 'log field stays Fahrenheit');
  assert.ok(app.includes("'Temperature (F)'"), 'CSV header stays F');
  assert.ok(app.includes('function syncTempC'), 'live °C echo');
  assert.ok(app.includes('mixMetricCaption'), 'tank mix metric strip');
  assert.ok(html.includes('US label units; metric appears after Calculate as a reference only.'), 'calculator hint');
  assert.ok(!html.includes('id="set-units"') && !html.includes('id="set-metric"'), 'no global unit toggle');
});

check('frontier UI: thumb tabs, inspector handoff, one home message, cab glare', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(/\.tab-nav-wrap \{[\s\S]*?position:\s*fixed/.test(css), 'tabs sit at the thumb');
  assert.ok(css.indexOf('.tab-nav-wrap') < css.indexOf('main {') || css.includes('bottom: 0'), 'thumb bar is docked');
  assert.ok(html.includes('id="dash-home-actions"') && html.includes('id="dash-log-spray"'));
  assert.ok(html.includes('Hand to inspector'));
  assert.ok(!html.includes('id="header-check-update"') || html.includes('Check for app updates'),
    'app update check is not a header chip');
  assert.ok(html.includes('id="set-cab-glare"') && app.includes('CAB_GLARE_KEY'));
  assert.ok(app.includes('function queueHomeMessages'));
  assert.ok(app.includes("['ios-storage-banner', 'dash-keep-book', 'backup-banner', 'send-nag-banner', 'gather-hint', 'install-banner']"));
  assert.ok(/el\.hidden = false;\n\s*queueHomeMessages\(\);/.test(app),
    'install banner re-queues so Keep this book stays the one Home message');
  assert.ok(/=== 'uncertain'\n\s*\? 'duty unverified'/.test(app),
    'researched privateDuty none must not show duty unverified');
  assert.ok(html.includes('id="log-more-record"') && html.includes('More for the record'));
  assert.ok(css.includes('body.cab-glare'));
  assert.ok(css.includes('body.inspector-view'));
  assert.ok(!css.includes('radial-gradient(circle at 10%'), 'no decorative page wash');
  assert.ok(i18n.ES['Hand to inspector'] === 'Entregar al inspector');
  assert.ok(i18n.FR['Log'] === 'Registre');
  const printAt = css.indexOf('@media print');
  const printClose = css.indexOf('\n}', css.indexOf('.posting-sheet th'));
  const inspectorAt = css.indexOf('.inspector-bar {');
  assert.ok(printAt > 0 && printClose > printAt && inspectorAt > printClose,
    'inspector paper styles are not trapped in print');
});

check('share plays: public page, generic CSV chooser, restore card, one-pagers', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const inspector = fs.readFileSync(path.join(root, 'inspector.html'), 'utf8');
  const extension = fs.readFileSync(path.join(root, 'extension.html'), 'utf8');
  const vercel = fs.readFileSync(path.join(root, 'vercel.json'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const csvSrc = fs.readFileSync(path.join(root, 'csv-import.js'), 'utf8');
  assert.ok(start.includes('Open the logger') && start.includes('id="start-state"'));
  assert.ok(start.includes('Open the logger — no card'));
  assert.ok(start.includes('Logging stays open until checkout is live'));
  assert.ok(!start.includes('Try the logger — 30 days, no card'));
  assert.ok(start.includes('If you spray') && start.includes('custom-applicator'));
  assert.ok(start.includes('grower’s book') || start.includes("grower's book"));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(start), 'public page does not name other products');
  assert.ok(!start.includes('Names on those buttons'));
  assert.ok(!start.includes('v2.9.59'), 'public page keeps version out of copy');
  assert.ok(start.includes('id="start-copy-link"'));
  assert.ok(start.includes('mailto:practicalfarmtools@gmail.com') && inspector.includes('mailto:practicalfarmtools@gmail.com') &&
    extension.includes('mailto:practicalfarmtools@gmail.com'), 'public human on all three pages');
  assert.ok(start.includes('id="public-lang"') && start.includes('src="i18n.js"'));
  assert.ok(start.includes('type the EPA Reg. No. from the jug') && !start.includes('GitHub Pages'));
  assert.ok(extension.includes('start.html?state=IA') && extension.includes('start.html?state=ME'));
  assert.ok(html.includes('id="dash-clerk"') && html.includes('id="report-season-binder"'));
  const licSrc = fs.readFileSync(path.join(root, 'license.js'), 'utf8');
  assert.ok(/const LICENSE_PUBLIC_KEY_SPKI_B64 = '[A-Za-z0-9_-]{40,}'/.test(licSrc),
    'shipped public key can honor a signed license');
  assert.ok(fs.existsSync(path.join(root, 'tools/watch-citations.js')));
  assert.ok(html.includes('id="dash-keep-book"') && html.includes('Keep this book'));
  assert.ok(html.includes('id="import-honesty"') && html.includes('never invent REI, PHI, or rates'));
  assert.ok(html.includes('id="dash-keep-book"') && html.indexOf('id="dash-keep-book"') < html.indexOf('id="dash-working"'),
    'keep-book sits above working Home so the restore card is the fourth beat');
  assert.ok(inspector.includes('opens without an account') || inspector.includes('without an account'));
  assert.ok(inspector.includes('The label is the law'));
  assert.ok(extension.includes('State-shaped log') && extension.includes('Label is the law'));
  assert.ok(html.includes('id="csv-import-card"') && html.includes('id="csv-import-file"'));
  assert.ok(html.includes('Choose a CSV you already have'));
  assert.ok(!html.includes('data-import-kit'));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(html), 'logger does not name other products');
  assert.ok(html.includes('not affiliated') && html.includes('is not uploaded'));
  assert.ok(html.includes('id="backup-restore-card"') && html.includes('Print restore card'));
  assert.ok(html.includes('href="start.html"') && html.includes('href="inspector.html"'));
  assert.ok(app.includes('function printRestoreCard') && app.includes('describeMappedColumns'));
  assert.ok(!app.includes('importKitHint'));
  assert.ok(sw.includes('./start.html') && sw.includes('./inspector.html') && sw.includes('./extension.html'));
  assert.ok(vercel.includes('"/start.html"'));
  assert.ok(vercel.includes('"source": "/"') && vercel.includes('"redirects"'),
    'live / redirects to the public page so index.html does not win');
  assert.strictEqual(i18n.ES['Bring last season in'], 'Traer la temporada pasada');
  assert.strictEqual(i18n.FR['Print restore card'], 'Imprimer la fiche de restauration');
  assert.strictEqual(i18n.ES['Choose a CSV you already have'], 'Elija un CSV que ya tenga');
  const terms = fs.readFileSync(path.join(root, 'TERMS.md'), 'utf8');
  assert.ok(terms.includes('## 3. Files you bring from other software'));
  assert.ok(terms.includes('not uploaded to us'));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(terms));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(inspector));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(extension));
  const csv = require(path.join(root, 'csv-import.js'));
  assert.ok(csv.THIRD_PARTY_FILE_NOTE.includes('not affiliated'));
  assert.ok(csv.THIRD_PARTY_FILE_NOTE.includes('not uploaded'));
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(csvSrc), 'csv-import does not name other products');
  const pricing = fs.readFileSync(path.join(root, 'PRICING.md'), 'utf8');
  const lane = fs.readFileSync(path.join(root, 'docs', 'stay-in-lane-blueprint.md'), 'utf8');
  const named = /SprayLedger|Farm Spray Pro|AgriXP|FieldView|FarmLogs|Bushel Farm|Agrian|Agworld|Croptracker|John Deere/;
  assert.ok(!named.test(pricing), 'PRICING.md does not keep a named competitor table');
  assert.ok(!named.test(lane), 'stay-in-lane does not name other products');
});

check('v2.9.30: cab A+ restage, compact mix, send-now, device role', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const farmFile = fs.readFileSync(path.join(root, 'farm-file.js'), 'utf8');
  const store = fs.readFileSync(path.join(root, 'store.js'), 'utf8');
  const how = fs.readFileSync(path.join(root, 'how.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const listing = fs.readFileSync(path.join(root, 'docs', 'suite-listing.md'), 'utf8');
  const hasher = fs.readFileSync(path.join(root, 'tools', 'watch-citations.js'), 'utf8');
  const manifest = fs.readFileSync(path.join(root, 'manifest.json'), 'utf8');
  assert.ok(app.includes('function restageCabMix'));
  assert.ok(app.includes('restageApplicator'), 'next field keeps the applicator');
  assert.ok(app.includes("startsWith('Same mix')"), 'state reshape keeps the next-field title');
  assert.ok(app.includes('function afterCabSaveCatchUp'));
  assert.ok(app.includes('function setMixCompact'));
  assert.ok(app.includes('function stampSprayNowClock'));
  assert.ok(app.includes('function clearCopiedConditions'));
  assert.ok(/async function duplicateLastSpray[\s\S]*logForceExpand = false/.test(app),
    'Duplicate last parks extra boxes');
  assert.ok(/async function duplicateLastSpray[\s\S]*clearCopiedConditions/.test(app),
    'Duplicate last does not copy stale weather');
  assert.ok(html.includes('id="app-stamp-weather"') && html.includes('Stamp weather'));
  assert.ok(html.includes('id="set-device-role"') && html.includes('id="keep-book-send"'));
  assert.ok(html.includes('id="keep-book-connect"') && html.includes('id="keep-book-role-cab"'));
  assert.ok(html.includes('id="send-nag-solo"'));
  assert.ok(css.includes('.app-product-row.is-compact .apr-main'));
  assert.ok(store.includes("deviceRole: ''"));
  assert.ok(farmFile.includes('if (opts.autoBackupOn) return false'));
  assert.ok(farmFile.includes("if (role === 'shop' || role === 'solo') return false"));
  assert.ok(app.includes("data.meta.lastSendAt = data.meta.lastBackupAt"));
  assert.ok(how.includes('one tap') || how.includes('one JSON file'));
  assert.ok(!app.includes('WebRTC'));
  assert.ok(!html.includes('syncs to our cloud'));
  assert.ok(how.includes('id="public-lang"') && how.includes('src="i18n.js"'));
  assert.ok(how.includes('mailto:practicalfarmtools@gmail.com'));
  assert.ok(!how.includes('serviceWorker') && !how.includes('sw.js'), 'how.html has no service worker');
  assert.ok(!/SprayLedger|Farm Spray Pro|AgriXP/.test(how));
  assert.ok(how.includes('We never store the book') || how.includes('We never store the book.'));
  assert.ok(start.includes('href="how.html"'));
  assert.ok(html.includes('href="how.html"') && html.includes('How restore works'));
  assert.ok(html.includes('Send a file to the shop'));
  assert.ok(html.includes('Share logs between devices'));
  assert.ok(sw.includes('./how.html'));
  assert.ok(app.includes("new Set(['where', 'products'])"), 'cab core is Where + Products');
  assert.ok(app.includes('function updateCabToolbar') && app.includes('function maybeReadAutoBackup'));
  assert.ok(app.includes('Caught up from the connected backup file.'));
  assert.ok(app.includes('launchQueue') && manifest.includes('file_handlers'));
  assert.ok(hasher.includes('--summary') && hasher.includes('function printSummary'));
  assert.ok(listing.includes('NOT LIVE') && listing.includes('pesticide.practicalfarmtools.com'));
  assert.ok(listing.includes('Coming soon') && !listing.includes('Status:** Active'));
  assert.ok(listing.includes('Delete from the live catalog card'));
  assert.ok(!start.includes('pesticide.practicalfarmtools.com is live'));
});

check('v2.9.34: sticky Next coach; empty mix row hides rate until a product is picked', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  assert.ok(html.includes('id="app-log-next"') && html.includes('id="app-log-next-btn"'));
  assert.ok(app.includes('function nextLogStep') && app.includes('function updateLogNext'));
  assert.ok(app.includes("text: 'Next: pick the field'"));
  assert.ok(app.includes("text: 'Next: pick a product, or Scan label'"));
  assert.ok(app.includes("text: 'Ready to save.'"));
  assert.ok(app.includes("addEventListener('click', goLogNext)"));
  assert.ok(app.includes('syncMixRowPresence') && css.includes('.app-product-row:not(.has-product)'));
  assert.ok(css.includes('.log-next') && css.includes('position: sticky'));
  assert.ok(!app.includes('function logWizard'), 'one-page form, not a wizard');
});

check('v2.9.35: one cab voice — Next, quiet save, inviting copy', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(html.includes('id="app-log-next"') && html.includes('id="app-log-next-btn"'));
  assert.ok(html.includes('id="app-save-honesty"') && html.includes('The label is the law.'));
  assert.ok(html.includes('id="app-save-draft-hint"') && html.includes('Save a draft anytime.'));
  assert.ok(html.includes('Save this spray'));
  assert.ok(!html.includes('Save — required boxes filled'));
  assert.ok(!/id="app-save-btn"[^>]*>[^<]*(complete|legal)/i.test(html));
  assert.ok(app.includes("tr('Update this spray')"));
  assert.ok(app.includes("text: 'Ready to save.'"));
  assert.ok(!app.includes("text: 'Ready to save. Extra boxes stay under More.'"));
  assert.ok(!app.includes('field(s) still missing'));
  assert.ok(app.includes('function showSaveMissingChips'));
  assert.ok(app.includes("toast('Time is now. Pick the field.')"));
  assert.ok(app.includes('function syncFormTitleChrome'));
  assert.ok(!html.includes('btn-lg" id="app-spray-now"'));
  assert.ok(html.includes('id="app-form-title" hidden'));
  assert.ok(css.includes('.app-save-honesty') && css.includes('.cab-toolbar .btn'));
  assert.ok(start.includes('Your spray book, on this device'));
  assert.ok(start.includes('Log in the cab. Hand the inspector a file.'));
  assert.ok(!start.includes('Powerful and intuitive'));
  assert.ok(!start.includes('huge farms buy software'));
  assert.ok(start.includes('Open the logger — no card'));
  assert.ok(html.includes('Logging stays open until checkout is live'));
  assert.strictEqual(i18n.t('es', 'Ready to save.'), 'Listo para guardar.');
  assert.strictEqual(i18n.t('fr', 'Update this spray'), 'Mettre à jour cette pulvérisation');
  assert.notStrictEqual(i18n.t('pt-BR', 'Time is now. Pick the field.'), 'Time is now. Pick the field.');
});

check('v2.9.37: mix search is first-class; scan is optional; map full screen', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const scale = fs.readFileSync(path.join(root, 'farm-scale.js'), 'utf8');
  const products = html.split('data-log-section="products"')[1].split('data-log-section="when"')[0];
  assert.ok(products.indexOf('id="app-product-filter"') < products.indexOf('id="recent-products"'),
    'matches sit under Find a product');
  assert.ok(products.indexOf('id="recent-products"') < products.indexOf('id="app-scan-label-btn"'),
    'type-to-find and matches sit above Scan label');
  assert.ok(html.includes('id="app-mix-find-wrap"') && html.includes('Find a product'));
  assert.ok(!/id="app-product-filter"[^>]*\bhidden\b/.test(html), 'mix search is not gated on library size');
  assert.ok(html.includes('Scan label is optional'));
  assert.ok(!html.includes('btn-primary btn-lg camera-file-btn" id="app-scan-label-btn"'));
  assert.ok(html.includes('btn-secondary camera-file-btn" id="app-scan-label-btn"'));
  assert.ok(app.includes("text: 'Next: pick a product, or Scan label'"));
  assert.ok(app.includes("const find = $('#app-product-filter')"));
  assert.ok(app.includes('if (mixFilter) mixFilter.hidden = false'));
  assert.ok(app.includes('function mixFindQuery'));
  assert.ok(app.includes('FarmScale.mixProductHits') && scale.includes('function mixProductHits'));
  assert.ok(app.includes("tr('Matches:')") && app.includes('No library match. Scan label or add the product.'));
  assert.ok(html.includes('id="map-fullscreen"') && html.includes('>Full screen<'));
  assert.ok(app.includes('function setMapFullscreen') && app.includes('function isMapFullscreen'));
  assert.ok(app.includes("tr('Exit full screen')"));
  assert.ok(app.includes("mapEl.style.height = ''"));
  assert.ok(css.includes('body.map-fullscreen') && css.includes('.mix-find'));
  assert.ok(/\.tab-nav-wrap \{[\s\S]*?z-index:\s*2000/.test(css), 'thumb bar stays above Leaflet after full screen');
  assert.ok(!app.includes('function logWizard'));
  assert.strictEqual(i18n.t('es', 'Find a product'), 'Hallar un producto');
  assert.strictEqual(i18n.t('fr', 'Full screen'), 'Plein écran');
  assert.strictEqual(i18n.t('es', 'Matches:'), 'Coincidencias:');
  assert.notStrictEqual(
    i18n.t('pt-BR', 'Type a name or EPA # from your library. Scan label is optional.'),
    'Type a name or EPA # from your library. Scan label is optional.'
  );
});

check('v2.9.33: mix Scan label is primary; picking a product does not collapse the rate', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const mix = html.split('id="app-mix-scan-row"')[1].split('id="app-products"')[0];
  assert.ok(mix.indexOf('id="app-scan-label-btn"') < mix.indexOf('id="app-scan-jug"'),
    'Scan label is the first mix scan control');
  assert.ok(mix.includes('>Scan label'));
  assert.ok(mix.includes('>Scan barcode'));
  const onRow = app.split('function onRowProductChange')[1].split('function computeRowTotal')[0];
  assert.ok(!onRow.includes('setMixCompact'), 'selecting a product does not compact the rate row');
  const totals = app.split('function computeMixTotals')[1].split('\n  //')[0];
  assert.ok(!totals.includes('setMixCompact'), 'auto total does not collapse the mix');
  assert.ok(/async function duplicateLastSpray[\s\S]*setMixCompact\(true\)/.test(app),
    'Duplicate last still compact filled rows');
  assert.ok(/function restageCabMix[\s\S]*setMixCompact\(true\)/.test(app),
    'restage still compact filled rows');
  assert.ok(app.includes("row.classList.remove('is-compact')") && app.includes('enter the label rate'));
  assert.ok(app.includes('function enhanceLabelImage') && app.includes('await enhanceLabelImage(file)'));
  assert.ok(css.includes('.mix-scan-row #app-scan-label-btn'));
});

check('v2.9.32: empty BUY_URL keeps logging open and does not start a trial', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const lic = require(path.join(root, 'license.js'));
  assert.ok(app.includes('checkoutUrl: BUY_URL'));
  assert.ok(app.includes("if (!(BUY_URL || '').trim())"));
  assert.ok(app.includes('delete data.meta.trialStartedAt'));
  assert.ok(html.includes('Logging stays open until checkout is live'));
  assert.ok(start.includes('Open the logger — no card'));
  const open = lic.resolveLicenseState({
    trialStartedAt: Date.now() - 40 * 86400000,
    now: Date.now(),
    keyValid: false,
    hasKey: false,
    checkoutUrl: ''
  });
  assert.strictEqual(open.mode, 'open');
  assert.strictEqual(open.pro, true);
});

check('v2.9.31: owner-ops kit — mailbox checkout, delivery letter, owner-next', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const owner = fs.readFileSync(path.join(root, 'docs', 'owner-next.md'), 'utf8');
  const pathAhead = fs.readFileSync(path.join(root, 'docs', 'path-ahead-blueprint.md'), 'utf8');
  const signer = fs.readFileSync(path.join(root, 'tools', 'sign-license.js'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const note = 'Paste a license key from your purchase email. Until checkout is live, email practicalfarmtools@gmail.com. Spray logs stay on this device either way.';
  assert.ok(html.includes(note));
  assert.strictEqual((html.match(/id="lock-checkout-note"/g) || []).length, 1);
  assert.ok(i18n.ES[note] && i18n.FR[note] && i18n.PT_BR[note]);
  assert.ok(signer.includes('function deliveryBody') && signer.includes('--mail'));
  assert.ok(signer.includes('if (require.main === module)'));
  assert.ok(owner.includes('docs/suite-listing.md'));
  assert.ok(owner.includes('node tools/sign-license.js'));
  assert.ok(pathAhead.includes('Status: superseded'));
  assert.ok(owner.includes('Back up the signing key'));
});

check('v2.9.38: class picker asks which record list; hints stay honest', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const startJs = fs.readFileSync(path.join(root, 'start.js'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const Compliance = require(path.join(root, 'compliance.js'));
  assert.ok(html.includes('This log is for'));
  assert.ok(html.includes('My crop on my land'));
  assert.ok(html.includes('Commercial record list'));
  assert.ok(html.includes('id="class-pick-hint"'));
  assert.ok(html.includes('id="first-run-class"') && html.includes('id="set-applicator-class"'));
  const firstRun = html.split('id="first-run-class-pick"')[1].split('id="dash-setup-steps"')[0];
  assert.ok(firstRun.includes('data-class="private"') && firstRun.includes('data-class="commercial"'));
  assert.ok(!firstRun.includes('data-class="both"'), 'both is Settings-only, not a first-run card');
  assert.ok(firstRun.includes('option value="both"'), 'hidden first-run select still accepts ?class=both');
  const bothHint = 'Need crop sprays and commercial-category sprays in one book? After Save farm, Settings → This book covers both.';
  assert.ok(firstRun.includes(bothHint), 'first-run points to Settings for both');
  assert.ok(firstRun.includes('id="class-pick-both-hint"'));
  const settingsPick = html.split('id="set-class-pick"')[1].split('Default applicator name')[0];
  assert.ok(settingsPick.includes('data-class="both"') && settingsPick.includes('This book covers both'));
  assert.ok(!settingsPick.includes('After Save farm'), 'Settings already has the both card');
  assert.ok(!start.includes(bothHint), 'start.html has no Settings both pointer');
  assert.ok(!/Agricultural Basic/.test(html) && !/Agricultural Basic/.test(app),
    'no Maine exam name in product UI');
  assert.ok(!/agricultural_basic/.test(app));
  assert.ok(app.includes("$('#first-run-class')") && app.includes("$('#set-applicator-class')"));
  assert.ok(/value="private"|'private'/.test(app) && app.includes("'commercial'") && app.includes("'both'"));
  assert.ok(start.includes('This log is for') && start.includes('My crop on my land'));
  assert.ok(start.includes('Commercial record list'));
  assert.ok(!start.includes('data-class="both"'));
  assert.ok(start.includes('Selling your crop wholesale or retail is still My crop on my land'));
  assert.ok(start.includes('custom-applicator CRM'));
  const ia = Compliance.classPickHint({ applicatorClass: 'private', privateDuty: 'none', stateName: 'Iowa' });
  assert.ok(/quiet|for-hire/.test(ia.sentence));
  const me = Compliance.classPickHint({ applicatorClass: 'private', privateDuty: 'required', stateName: 'Maine' });
  assert.ok(/private record list/.test(me.sentence));
  assert.ok(!/quiet/.test(me.sentence));
  assert.ok(typeof Compliance.classPickHint === 'function');
  assert.ok(startJs.includes('function classPickHint'));
  assert.strictEqual(i18n.t('es', 'This log is for'), 'Este registro es para');
  assert.strictEqual(i18n.t('fr', 'My crop on my land'), 'Ma culture sur ma terre');
  assert.ok(i18n.t('pt-BR', 'In {State}, a grower log stays quiet on for-hire boxes. Confirm with the agency.').includes('{State}'));
  assert.ok(app.includes('function paintClassPick') && app.includes('function bindClassPick'));
});

check('v2.9.39: tablet form rows, device kicker, refuse next to class cards', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  assert.ok(/@media \(max-width: 900px\) \{\s*\n\s*\.form-row/.test(css),
    'form rows collapse by 900px so iPad portrait is not four-across');
  assert.ok(start.includes('Your spray book, on this device'));
  assert.ok(!start.includes('Your spray book, on this phone'));
  const refuse = 'Spraying other people’s farms for hire? Use a custom-applicator tool. This is the grower’s book.';
  const startPick = start.split('id="start-class-pick"')[1].split('id="start-copy-link"')[0];
  assert.ok(startPick.includes(refuse), 'custom-applicator refusal sits on the class picker');
  assert.ok(startPick.includes('class-pick-refuse'));
  assert.ok(html.includes('class-pick-refuse') && html.includes(refuse));
  const whoIdx = start.indexOf('Who this is for');
  const refuseIdx = start.indexOf('class-pick-refuse');
  assert.ok(refuseIdx > 0 && whoIdx > refuseIdx, 'refusal is next to the cards, not only later');
  const commCard = start.split('data-class="commercial"')[1].split('</button>')[0];
  assert.ok(!commCard.includes(refuse), 'v2.9.51: the refusal is a footnote, not the commercial card body');
  assert.strictEqual(i18n.ES['Open citation'], 'Abrir la referencia');
  assert.ok(i18n.ES['Pick your state. The form changes.']);
  assert.ok(i18n.ES['Add a field, add one jug, log this spray.']);
  assert.ok(!/Agricultural Basic/.test(html) && !/Agricultural Basic/.test(start));
});

check('v2.9.40: refuse lives in the commercial card; farmer copy drops this host', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const refuse = 'Spraying other people’s farms for hire? Use a custom-applicator tool. This is the grower’s book.';
  const startComm = start.split('data-class="commercial"')[1].split('</button>')[0];
  const firstRun = html.split('id="first-run-class-pick"')[1].split('id="dash-setup-steps"')[0];
  const firstComm = firstRun.split('data-class="commercial"')[1].split('</button>')[0];
  const foot = '<p class="card-hint class-pick-foot class-pick-refuse">' + refuse + '</p>';
  assert.ok(!startComm.includes('class-pick-refuse') && !firstComm.includes('class-pick-refuse'));
  assert.ok(start.includes(foot) && firstRun.includes(foot), 'refusal is a footnote under the cards');
  assert.strictEqual(html.split(foot).length, 3, 'first run and Settings both carry the footnote');
  assert.ok(start.includes('<strong>Commercial record list</strong>'));
  assert.ok(firstComm.includes('commercial or public-agency license'));
  assert.ok(!html.includes('Office boxes, not a dispatch book') && !start.includes('Office boxes, not a dispatch book'));
  assert.ok(!start.includes('Commercial applicator work'));
  assert.ok(!html.includes('Commercial applicator work'));
  assert.ok(start.includes('Logging stays open until checkout is live'));
  assert.ok(!start.includes('on this host until checkout'));
  assert.ok(html.includes('Logging stays open until checkout is live'));
  assert.ok(!html.includes('on this host until checkout'));
  assert.ok(css.includes('.class-pick-refuse {'));
  assert.ok(i18n.ES['Commercial record list']);
  assert.notStrictEqual(i18n.t('es', refuse), refuse);
  assert.ok(!i18n.t('es', 'Open the logger. Logging stays open until checkout is live — no card.').includes('host'));
});

check('v2.9.43: jug-style EPA fallback, shorter class copy, Inter titles', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const rank = fs.readFileSync(path.join(root, 'epa-rank.js'), 'utf8');
  const api = fs.readFileSync(path.join(root, 'api', 'epa.js'), 'utf8');
  const app = appSource();
  const grower = 'I spray my crop on land I own or rent. Selling the harvest does not change this.';
  assert.ok(rank.includes('function fallbackQueries'));
  assert.ok(api.includes('fallbackQueries(query)'));
  assert.ok(html.includes(grower) && start.includes(grower));
  assert.ok(!html.includes('whatever my state calls that card'));
  assert.ok(!html.includes('clients, signatures, a crew with roles'));
  assert.ok(html.includes('Live EPA catalog by jug name or EPA number'));
  assert.ok(html.includes('PyGanic 5.0 or 1021-1750'));
  assert.ok(css.includes("--font-title: 'Inter'"));
  assert.ok(!/font-family:\s*'Outfit'/.test(css));
  assert.ok(!sw.includes('outfit-latin'));
  assert.ok(html.includes('inter-latin-700-normal.woff2'));
});

check('v2.9.44: first-run points to Settings for This book covers both', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const bp = fs.readFileSync(path.join(root, 'docs', 'class-picker-blueprint.md'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const hint = 'Need crop sprays and commercial-category sprays in one book? After Save farm, Settings → This book covers both.';
  const firstRun = html.split('id="first-run-class-pick"')[1].split('id="dash-setup-steps"')[0];
  const settingsPick = html.split('id="set-class-pick"')[1].split('Default applicator name')[0];
  assert.ok(firstRun.includes(hint));
  assert.ok(!firstRun.includes('data-class="both"'));
  assert.ok(settingsPick.includes('data-class="both"'));
  assert.ok(!settingsPick.includes(hint));
  assert.ok(!start.includes(hint));
  assert.ok(bp.includes('What this replaced'));
  assert.ok(!bp.includes('Why the current picker fails'));
  assert.ok(!bp.includes('Show every box'));
  assert.ok(i18n.t('es', hint).includes('Este libro cubre ambos'));
  assert.ok(i18n.t('fr', hint).includes('Ce livre couvre les deux'));
  assert.ok(i18n.t('pt-BR', hint).includes('Este livro cobre os dois'));
});

check('schema default version is 6 (shed, plans, sites arrays)', () => {
  const store = fs.readFileSync(path.join(root, 'store.js'), 'utf8');
  assert.ok(/version:\s*6/.test(store));
  assert.ok(store.includes('d.version = 6'));
});

check('state-dataset blueprint specifies in-app keep-current without a live legal feed', () => {
  const bp = fs.readFileSync(path.join(root, 'docs', 'state-dataset-blueprint.md'), 'utf8');
  assert.ok(bp.includes('Keeping states current (in the app)'), 'keep-current section');
  assert.ok(bp.includes('reviewedAt'), 'per-state last-checked date');
  assert.ok(bp.includes('STATE_LAWS_RESEARCH_DATE'), 'exported file edition date');
  assert.ok(bp.includes('Batch H'), 'Settings dates are a named batch');
  assert.ok(bp.includes('Stale copy, not auto-demote'), 'calendar must not flip verification');
  assert.ok(bp.includes('12 months'), 'stale window');
  assert.ok(bp.includes('Monitoring legal changes (outside the app)'), 'off-app monitor, not in-cab scrape');
  assert.ok(bp.includes('--watch-list'), 'maintainer URL export');
  assert.ok(bp.includes('docs/state-maintainer-playbook.md'), 'from-here playbook');
  assert.ok(!/live statute feed/i.test(bp) || bp.includes('There is no live statute feed'), 'no live statute feed');
  ['scraper', 'grower-editable', 'Crowdsource', 'Auto-parse PDFs'].forEach((refuse) => {
    assert.ok(bp.includes(refuse), 'refuses ' + refuse);
  });
  assert.ok(/Ordinary compliance\s+tests must not fail solely because a date is old/.test(bp));
});

check('v2.9.42: Next line names product-record boxes and jumps to that box in the product editor', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const i18n = require(path.join(root, 'i18n.js'));
  const Compliance = require(path.join(root, 'compliance.js'));

  function literal(name) {
    const m = app.match(new RegExp('const ' + name + ' = (\\{[\\s\\S]*?\\n\\});'));
    assert.ok(m, name + ' map is defined in app.js');
    return vm.runInNewContext('(' + m[1] + ')');
  }
  const editorMap = literal('PRODUCT_EDITOR_FIELDS');
  const rowMap = literal('PRODUCT_ROW_FIELD_CLASS');

  // Every product-section compliance name has a jump: either a mix-row
  // input on the log form or a box in the product editor.
  Compliance.PRODUCT_SECTION_FIELDS.forEach((name) => {
    assert.ok(editorMap[name] || rowMap[name], 'jump map covers ' + name);
  });
  // The one the Maine tester could not find lives on the product.
  assert.strictEqual(editorMap.active_ingredient.input, '#prod-ai');
  Object.entries(editorMap).forEach(([name, spec]) => {
    assert.ok(spec.prop && spec.input, name + ' has prop + input');
    assert.ok(html.includes('id="' + spec.input.slice(1) + '"'), spec.input + ' exists in the product editor');
  });
  Object.values(rowMap).forEach((cls) => {
    assert.ok(app.includes('class="' + cls + '"'), cls + ' exists on the mix row');
  });

  // Copy stays one voice: the label, then where it lives. No second sentence.
  assert.ok(app.includes("where: PRODUCT_EDITOR_FIELDS[m.name] ? 'on the product' : ''"));
  assert.ok(app.includes("tr(step.text) + (step.where ? ' — ' + tr(step.where) : '')"));
  assert.strictEqual(i18n.t('es', 'on the product'), 'en el producto');
  assert.strictEqual(i18n.t('fr', 'on the product'), 'sur le produit');
  assert.strictEqual(i18n.t('pt-BR', 'on the product'), 'no produto');

  // The jump lands on the box, and Save / Cancel in the editor returns to
  // the record instead of stranding the user in the product library.
  assert.ok(app.includes('function returnToLogFromProductEditor'));
  assert.ok(app.includes('productEditorReturnToLog = true'));
  const editorSubmit = app.split("$('#product-form').addEventListener('submit'")[1].split("$('#prod-cancel-btn')")[0];
  assert.ok(editorSubmit.includes('returnToLogFromProductEditor()'), 'Save product returns to the log');
  const cancel = app.split("$('#prod-cancel-btn').addEventListener('click'")[1].split('});')[0];
  assert.ok(cancel.includes('returnToLogFromProductEditor()'), 'Cancel edit returns to the log');
  assert.ok(app.includes("if (name !== 'products') productEditorReturnToLog = false;"), 'leaving Products any other way forgets the return');
  assert.ok(!app.includes('PRODUCT_IDENTITY_FIELD_PROP'), 'one jump map, not two');

  // The Next line reads as tappable without hover.
  const nextGo = css.split('.log-next-go {')[1].split('}')[0];
  assert.ok(nextGo.includes('text-decoration: underline'));
  assert.ok(css.includes('.log-next:not(.is-ready) .log-next-go::after'));
});

check('v2.9.46: tab-nav offset never pins the sticky Save bar under the nav', () => {
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const nav = app.split('function initLogSectionNav()')[1].split("nav.addEventListener('click'")[0];
  assert.ok(nav.includes('new ResizeObserver(setNavOffset).observe(wrap)'), 're-measures when #app-shell un-hides');
  assert.ok(nav.includes("removeProperty('--tab-nav-h')"), 'a hidden nav falls back to the CSS default');
  assert.ok(!/setProperty\('--tab-nav-h',\s*\(wrap \? wrap\.offsetHeight/.test(nav), 'no unconditional write of a 0px height');
  assert.ok(/:root[^}]*--tab-nav-h:\s*4\.35rem/.test(css), 'CSS default exists for the fallback');
  const chips = app.split('function showSaveMissingChips(result)')[1].split('\n}\n')[0];
  assert.ok(chips.includes('missingBox.scrollIntoView'), 'blocked save brings the Missing chips into view');
});

check('v2.9.46: product library opens the editor from a row and stacks as cards on phones', () => {
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(app.includes('<tr class="product-row" data-open-product="${p.id}">'));
  assert.ok(app.includes("if (e.target.closest('a, button, input, select, textarea')) return;"), 'Delete and links do not also open the editor');
  assert.ok(app.includes("addFromLabel(p, 'prod-rei')") && app.includes("addFromLabel(p, 'prod-phi')"), 'empty REI / PHI offer the label path');
  const phone = css.split('@media (max-width: 640px) {\n  .product-table thead')[1];
  assert.ok(phone && phone.includes('display: block'), 'rows become cards under 640px');
});

check('v2.9.48: first blocked save leads with the one-step Next line, not a count', () => {
  const app = appSource();
  const blocked = app.split("if (!asDraft && data.settings.strictCompliance !== false && !result.complete) {")[1].split('return;')[0];
  assert.ok(blocked.includes('const step = nextLogStep();'));
  assert.ok(blocked.indexOf('tr(step.text)') < blocked.indexOf('Strict mode: fill'), 'Next line first; count only as a fallback');
  assert.ok(blocked.includes("tr('Or save as incomplete draft.')"));
  assert.ok(blocked.includes('showSaveMissingChips(result)'), 'strict refusal unchanged');
});

check('v2.9.48: privateDuty-none states still tell private applicators to keep records', () => {
  const app = appSource();
  const i18n = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
  const honesty = app.split('function datasetHonestyLine(law, cls) {')[1].split('return bits')[0];
  assert.ok(honesty.includes('Keep records anyway'), 'Home / Log honesty line');
  const keep = 'Keep records anyway: some labels (dicamba, for one) require them, organic certifiers want 5 years, WPS farms keep application info 2 years, and a record is your defense in a drift complaint.';
  assert.ok(app.includes(`<p class="card-hint keep-anyway">${keep}</p>`), 'Settings state card');
  assert.ok(i18n.includes(`["${keep}", "`), 'translated');
  assert.ok(i18n.includes('["No private-applicator record duty in this state’s sources. Keep records anyway'), 'honesty line translated');
});

check('v2.9.48: iOS Safari tab gets the Safari-can-clear-this-book line ahead of every other Home message', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const i18n = fs.readFileSync(path.join(root, 'i18n.js'), 'utf8');
  const banner = html.split('id="ios-storage-banner"')[1].split('</div>\n    </div>')[0];
  const msg = 'Safari can clear this book if the app is not on your Home Screen. Tap Share, then Add to Home Screen, and keep a backup file.';
  assert.ok(banner.includes(msg) && banner.includes('id="ios-storage-download"') && banner.includes('id="ios-storage-dismiss"'));
  assert.ok(i18n.includes(`["${msg}", "`));
  assert.ok(app.includes("const order = ['ios-storage-banner', 'dash-keep-book', 'backup-banner',"), 'outranks keep-book, backup and install');
  const render = app.split('function renderIosStorageBanner() {')[1].split('\n  }\n')[0];
  assert.ok(render.includes('standalone: isStandaloneDisplay()'));
  assert.ok(render.includes('FarmFile.shouldShowIosStorageWarning'));
  assert.ok(!app.includes("localStorage.setItem('pesticide-logger.iosStorageDismissed', '1')"), 'dismissal is a timestamp, never permanent');
  assert.ok(app.split('function markBackedUp() {')[1].split('}')[0].includes('renderIosStorageBanner()'));
});

check('v2.9.48: WPS application-info print in Reports and beside the REI board', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(html.includes('id="report-wps-info"') && html.includes('id="dash-wps-info"'));
  assert.ok(html.indexOf('id="dash-wps-info"') - html.indexOf('id="dash-rei-board"') < 200, 'next to the REI board');
  assert.ok(app.includes("$('#report-wps-info').addEventListener('click', printWpsApplicationInfo)"));
  const fn = app.split('function printWpsApplicationInfo() {')[1].split('\n  }\n')[0];
  assert.ok(fn.includes('FarmFile.wpsApplicationRows(sortedApps(), { nowMs: now().getTime(), reiExpiry: Compliance.reiExpiry })'));
  assert.ok(fn.includes('window.print()'));
});

check('v2.9.49: spray history stacks as cards on phones; Edit / Delete never scroll off', () => {
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(app.includes('<table class="record-table history-table">'));
  ['Date', 'Product', 'Field / crop', 'Area', 'Total applied', 'Applicator']
    .forEach((l) => assert.ok(app.includes(`data-label="\${esc(tr('${l}'))}"`), l));
  const phone = css.split('@media (max-width: 640px) {\n  .product-table thead, .field-table thead, .history-table thead')[1];
  assert.ok(phone && phone.includes('display: block') && phone.includes('.history-table td.row-actions {'));
});

check('v2.9.47: weather is NWS (public domain) — no Open-Meteo free tier in a paid app', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const spray = fs.readFileSync(path.join(root, 'spray-window.js'), 'utf8');
  [app, html, spray].forEach((src) => assert.ok(!/open-meteo/i.test(src), 'no Open-Meteo request or copy'));
  const csp = html.match(/connect-src ([^;]*);/)[1];
  assert.strictEqual(csp.trim(), "'self' https://api.weather.gov");
  assert.ok(html.indexOf('src="nws-weather.js"') > html.indexOf('src="spray-window.js"'));
  assert.ok(html.indexOf('src="nws-weather.js"') < html.indexOf('src="app.js"'));
  assert.ok(sw.includes("'./nws-weather.js'"), 'precached for offline boot');
  assert.ok(!/setRequestHeader|'User-Agent'/.test(app), 'browser default User-Agent (a custom one fails CORS)');
  assert.ok(app.includes('(NWS ${station.id}${miles})'), 'the stamp names its station');
  assert.ok(app.includes("' (NWS forecast grid — no station report)'"), 'grid fallback says so');
});

check('v2.9.47: satellite imagery is USGS public domain, not unauthenticated Esri', () => {
  const app = appSource();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(!app.includes('arcgisonline') && !html.includes('arcgisonline'));
  assert.ok(app.includes("'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}'"));
  assert.ok(app.includes('maxNativeZoom: 16'), 'USGS tiles stop at z16; closer zoom stretches instead of 404');
  assert.ok(app.includes("attribution: 'Imagery: USGS The National Map (USDA NAIP)'"));
  assert.strictEqual(html.match(/img-src ([^;]*);/)[1].trim(),
    "'self' data: blob: https://basemap.nationalmap.gov https://imagery.nationalmap.gov https://tile.openstreetmap.org");
  assert.ok(!sw.includes('nationalmap') && !sw.includes('tile.openstreetmap'), 'third-party tiles are never precached');
});

check('v2.9.48: Vercel CSP header matches the page CSP (both are enforced; the stricter wins)', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const header = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy').value;
  const meta = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
  assert.strictEqual(header, meta);
});

check('v2.9.47: persistent credits for every data source and vendored license', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const start = fs.readFileSync(path.join(root, 'start.html'), 'utf8');
  const credits = html.split('id="credits-details"')[1].split('</details>')[0];
  ['National Weather Service', 'USGS The National Map', 'OpenStreetMap', 'EPA', 'Leaflet', 'Tesseract.js', 'ZXing', 'Inter']
    .forEach((name) => assert.ok(credits.includes(name), name + ' credited in Settings'));
  ['vendor/leaflet/LICENSE', 'vendor/tesseract/LICENSE', 'vendor/zxing/LICENSE', 'vendor/fonts/OFL-Inter.txt']
    .forEach((f) => {
      assert.ok(credits.includes(f), f + ' linked');
      assert.ok(fs.existsSync(path.join(root, f)), f + ' ships');
    });
  const footer = start.split('<footer class="public-footer">')[1];
  assert.ok(/National Weather Service/.test(footer) && /USGS/.test(footer) && /OpenStreetMap/.test(footer));
});

check('v2.9.51: guided first run and an EPA lookup that finds the jug', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const store = require(path.join(root, 'store.js'));
  assert.ok(app.includes('function guideFirstRunNext'), 'each first-run save hands over the next step');
  assert.ok(/const guided = idx < 0 && firstRunActive\(\);/.test(app), 'first field save is guided');
  assert.ok(/const guided = idx < 0 && !productEditorReturnToLog && firstRunActive\(\);/.test(app), 'first product save is guided');
  assert.ok(!app.includes("toast('Farm saved — add a field next')"));
  assert.ok(app.includes("sentenceEl.hidden = !code"), 'class sentence waits for a state');
  const steps = store.firstRunSteps({ settings: {}, fields: [], products: [] });
  assert.ok(/EPA #/.test(steps[2].what), 'product step says how: the EPA number');
  assert.ok(app.includes(`s.goto === 'products' ? ' data-list-mode="epa"'`), 'product step opens EPA lookup');
  assert.ok(html.includes('id="qp-epa-lookup"') && html.includes('id="qp-epa-results"'), 'quick add looks up EPA');
  assert.ok(html.includes('id="app-epa-find"'), 'Log find offers EPA when the library has no match');
  assert.ok(html.indexOf('id="qp-epa"') < html.indexOf('id="qp-name"'), 'quick add asks for the EPA # first');
  assert.ok(app.includes('qpVerified = { ...verifiedFields(result)'), 'quick add saves the EPA verification');
  assert.ok(app.includes('EpaRank.jugRegNo(result)') && app.includes('EpaRank.jugCompany(result)'), 'records keep the jug number');
  assert.ok(app.includes('product-transfer-note'), 'library shows a transfer');
  assert.ok(html.includes('<strong>Most reliable:</strong> the EPA Reg. No. on the label'));
});

check('v2.9.52: OMRI link-out, product-form EPA lookup, phone layout and plain copy', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const app = appSource();
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const sw = require(path.join(root, 'spray-window.js'));
  assert.ok(app.includes('${omriLine(result, jugReg)}'), 'every EPA result carries an OMRI line');
  assert.ok(app.includes('EpaRank.omriSearchUrl('), 'OMRI links go to OMRI’s own search, not a copied list');
  assert.ok(html.includes('id="prod-omri-check"') && html.includes('id="qp-omri-check"'));
  assert.ok(app.includes('omriCheckedAt'), 'the grower’s OMRI mark is dated');
  assert.ok(html.includes('id="prod-epa-lookup"') && app.includes('async function lookupProductFormEpa'));
  assert.ok(html.indexOf('id="prod-epa"') < html.indexOf('id="prod-name"'), 'product form asks for the EPA # first');
  assert.ok(app.includes('record-table field-table') && app.includes(`data-label="\${esc(tr('Last spray'))}"`), 'fields become cards on phones');
  assert.ok(/@media \(max-width: 640px\)[\s\S]*\.field-table td\[data-label\]::before/.test(css));
  assert.ok(/\.toast \{[^}]*pointer-events: none/.test(css), 'toasts never swallow taps');
  assert.ok(app.includes('function liftToastAboveSaveBar'), 'toasts sit above the Save bar');
  assert.ok(css.includes('var(--log-sticky-h') && app.includes("'--log-sticky-h'"), 'Next jumps land below the sticky Next line');
  assert.ok(sw.isCoord(0) && !sw.isCoord(null) && !sw.isCoord(''), 'a missing pin is not 0,0');
  assert.strictEqual((app.match(/^\s*function plural\(/gm) || []).length, 1, 'one plural helper');
  for (const s of ['field(s)', 'product(s)', 'record(s)', 'spray(s)', 'year(s)']) {
    assert.ok(!app.includes(s) && !html.includes(s), `no "${s}"`);
  }
  assert.ok(html.includes('id="keep-book-actions"') && app.includes("actions.hidden = !role"), 'keep-book asks one question at a time');
});

check('v2.9.53: label finder shows EPA label sentences and never fills REI/PHI', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const finder = fs.readFileSync(path.join(root, 'app-label.js'), 'utf8');
  const api = fs.readFileSync(path.join(root, 'api', 'label.js'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  for (const id of ['prod-rei', 'prod-phi', 'qp-rei', 'qp-phi']) {
    assert.ok(!finder.includes(id), `the label finder never touches #${id}`);
  }
  assert.ok(html.includes('id="prod-label-find"') && html.includes('id="qp-label-find"'));
  assert.deepStrictEqual([...new Set(api.match(/req\.query\.\w+/g))], ['req.query.reg'], 'the label proxy takes only a reg number');
  assert.ok(api.includes('LABEL_FILE.test('), 'only EPA label file names are fetched');
  assert.ok(sw.includes("'./label-text.js'") && sw.includes("'./app-label.js'") && !sw.includes('_vendor'), 'pdf.js stays on the server');
  assert.ok(html.includes('vendor/pdfjs/LICENSE') && fs.existsSync(path.join(root, 'api', '_vendor', 'pdfjs', 'LICENSE')), 'pdf.js credited');
  assert.strictEqual(vercel.functions['api/label.js'].includeFiles, 'api/_vendor/pdfjs/**');
});

check('v2.9.55: field mapper loads full-resolution NAIP up close; the map comes first', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const app = appSource();
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.ok(app.includes('FieldMap.naipTileUrl(c.x, c.y, c.z, this.options.tilePx)'), 'sharp tiles come from USGS NAIP Plus');
  assert.ok(app.includes('minZoom: FieldMap.sharpImageryMinZoom(dpr)') && app.includes('tilePx: FieldMap.sharpTilePx(dpr)'), 'sharp layer sized for the screen');
  assert.ok(/L\.layerGroup\(\[\s*L\.tileLayer\(\s*'https:\/\/basemap\.nationalmap\.gov/.test(app), 'cached tiles stay underneath the sharp ones');
  assert.ok(!sw.includes('imagery.nationalmap'), 'NAIP tiles are never precached');
  const pane = html.slice(html.indexOf('id="fields-map-pane"'), html.indexOf('<!-- ============ REPORTS'));
  assert.ok(pane.indexOf('id="field-map"') < pane.indexOf('id="map-add-corners"'), 'map sits above the drawing buttons');
  assert.ok(pane.indexOf('id="map-readout"') < pane.indexOf('id="map-use"'), 'acres read out right under the map');
  assert.ok(/class="map-view-tools"[\s\S]*id="map-locate"[\s\S]*id="map-fullscreen"/.test(pane), 'view buttons float on the map');
  assert.ok(pane.includes('<details class="map-help">'), 'long drawing tips fold away');
  assert.ok(css.includes('.btn:disabled {'), 'disabled buttons look disabled');
});

check('v2.9.56: every tab reads the same — one-row modes, one save row, one phone card', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const app = appSource();
  assert.ok(!/@media \(max-width: 720px\) \{\n  \.log-mode-toggle \{ flex-direction: column/.test(css), 'mode switch stays one row on phones');
  const bar = html.slice(html.indexOf('sticky-actions app-save-bar'), html.indexOf('</form>', html.indexOf('sticky-actions app-save-bar')));
  assert.ok(!bar.includes('app-save-draft-hint') && html.indexOf('id="app-save-honesty"') < html.indexOf('sticky-actions app-save-bar'),
    'Save hints sit above the sticky bar, not in it; the bar stays last in the form');
  assert.ok(css.includes('.app-save-bar #app-save-btn { order: 2; }'), 'Save and draft share one row on phones');
  const mix = html.slice(html.indexOf('<fieldset data-log-section="products">'), html.indexOf('<fieldset data-log-section="when">'));
  assert.ok(mix.indexOf('id="app-products"') < mix.indexOf('id="app-add-product"'), 'Add another product comes after the rows');
  assert.ok(app.includes(":scope > .state-req-tag:not([hidden]) ~ .state-req-tag"), 'one STATE tag per box');
  const history = html.slice(html.indexOf('id="log-history-pane"'), html.indexOf('<!-- ============ TANK MIX'));
  assert.ok(history.includes('id="app-due-banner"') && history.includes('>Past sprays</h3>'), 'completion clocks live with Past sprays');
  assert.ok(app.includes('data-due-edit=') && app.includes('editApp(btn.dataset.dueEdit)'), 'a clock line opens that spray');
  const home = html.slice(html.indexOf('id="tab-dashboard"'), html.indexOf('<!-- ============ SPRAY LOG'));
  assert.ok(home.indexOf('id="recent-apps"') < home.indexOf('id="dash-clerk"'), 'record keeping follows Recent sprays');
  assert.ok(home.includes('id="dash-all-sprays"') && !home.includes('+ Log a spray'), 'one Log button on Home');
  assert.ok(css.includes('.product-table tbody tr, .field-table tbody tr, .history-table tbody tr {'), 'one phone card for all three lists');
  assert.ok(app.includes('esc(fmtDate(last.date))'), 'field Last spray uses the app date format');
  assert.ok(app.includes('data-map-field=') && app.includes('function showFieldOnMap'), 'mapped fields open on the map');
  assert.ok(html.includes('id="calc-field"') && app.includes('function applyCalcField'), 'tank mix can start from a field');
  assert.ok(html.includes('data-report-range="season"') && app.includes('function reportRangeDates'), 'report date shortcuts');
  const reports = html.slice(html.indexOf('id="tab-reports"'), html.indexOf('report-action-group-label">For inspectors'));
  assert.ok(reports.includes('id="report-count"'), 'match count sits with the filters');
  assert.ok(html.includes('class="settings-jump"') && html.includes('id="set-commercial-details"'), 'settings jump bar; commercial boxes fold');
  assert.ok(app.includes('<details class="state-details">'), 'long state rule lists fold');
});

check('v2.9.57: shed, season limits, work orders, site pins, PHI sheet, wall screen', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const sync = fs.readFileSync(path.join(root, 'app-sync.js'), 'utf8');
  ['shed.js', 'season-limits.js', 'work-order.js', 'app-shed.js', 'app-plans.js'].forEach((f) => {
    assert.ok(fs.existsSync(path.join(root, f)), f);
    assert.ok(html.includes(f) && sw.includes('./' + f), f + ' is loaded and cached');
  });
  assert.ok(html.includes('id="products-shed-pane"') && !html.includes('id="products-mode-shed"'), 'shed is a view, not a fourth segment');
  assert.ok(html.includes('id="prod-limits"') && html.includes('id="plan-strip"'));
  assert.ok(html.includes('id="map-site-pin"') && html.includes('id="report-phi-sheet"') && html.includes('id="wall-screen"'));
  assert.ok(sync.includes('WorkOrder.isWorkOrder') && sync.includes('function reiBoardRows'));
  assert.ok(!fs.readFileSync(path.join(root, 'compliance.js'), 'utf8').includes('seasonLimits'));
});

check('v2.9.58: proprietary commercial license (no MIT claim in app or LICENSE)', () => {
  const lic = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
  const terms = fs.readFileSync(path.join(root, 'TERMS.md'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(lic.includes('All Rights Reserved') && !lic.includes('MIT License'));
  assert.ok(terms.includes('Proprietary') && !terms.includes('MIT-licensed'));
  assert.ok(!html.includes('MIT-licensed') && html.includes('All rights reserved'));
});

check('v2.9.59: Reports CSV button ignores DOM click event argument', () => {
  const rep = fs.readFileSync(path.join(root, 'app-reports.js'), 'utf8');
  assert.ok(rep.includes('Array.isArray(apps) ? apps : reportApps()'));
  assert.ok(!rep.includes("addEventListener('click', downloadCsv)"));
});

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nAll compliance regression checks passed.');
