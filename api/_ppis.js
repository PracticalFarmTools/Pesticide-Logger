/* Fast local EPA PPIS index reader for api/epa.js.
 *
 * Built from EPA's official public-domain daily PPIS archives via
 * tools/build-ppis-index.js and stored gzipped at api/_data/ppis-index.json.gz.
 * The leading underscore keeps Vercel from treating this file as its own endpoint.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { normalizeRegQuery, regBase, rankEpaResults } = require('../epa-rank.js');

const INDEX_PATH = path.join(__dirname, '_data', 'ppis-index.json.gz');
const SIG_NAMES = ['', 'Caution', 'Warning', 'Danger'];

let cached = null;

function loadIndex(customPath) {
  if (!customPath && cached) return cached;
  const p = customPath || INDEX_PATH;
  if (!fs.existsSync(p)) return null;
  const raw = zlib.gunzipSync(fs.readFileSync(p)).toString('utf8');
  const data = JSON.parse(raw);
  const byReg = new Map();
  const searchable = [];
  for (let i = 0; i < data.products.length; i++) {
    const row = data.products[i];
    byReg.set(row[0], row);
    const alts = Array.isArray(row[8]) ? row[8] : [];
    const hay = (row[1] + (alts.length ? ' ' + alts.join(' ') : '')).toLowerCase();
    const aiHay = (row[6] || []).map(([ci]) => (ci >= 0 ? data.chemicals[ci] || '' : '')).join(' ').toLowerCase();
    searchable.push({ row, hay, aiHay });
  }
  const built = { data, byReg, searchable };
  if (!customPath) cached = built;
  return built;
}

function hydrate(row, data, wantReg) {
  const reg = row[0];
  const flags = row[2];
  const cancelled = !!(flags & 1);
  const rup = !!(flags & 2);
  const company = row[5] >= 0 ? (data.companies[row[5]] || '') : '';
  const activeIngredients = (row[6] || []).map(([ci, pct]) => ({
    name: ci >= 0 ? (data.chemicals[ci] || '') : '',
    percent: pct ?? null
  })).filter((x) => x.name);
  const types = (row[7] || []).map((ti) => data.types[ti] || '').filter(Boolean);
  const altBrandNames = Array.isArray(row[8]) ? row[8].slice(0, 10) : [];
  const transferredFrom = Array.isArray(row[9])
    ? row[9].map(([r, ci, dt]) => ({
      regNo: r,
      company: ci >= 0 ? (data.companies[ci] || '') : '',
      date: dt || null
    }))
    : [];
  const transfer = wantReg && wantReg !== reg
    ? transferredFrom.find((t) => t.regNo === wantReg) || null
    : null;
  const labelReg = transfer ? transfer.regNo : reg;
  const out = {
    name: row[1],
    epaRegNo: reg,
    status: cancelled ? 'Cancelled' : 'Active',
    statusDate: row[4] || null,
    cancelled,
    rup,
    signalWord: SIG_NAMES[row[3]] || '',
    activeIngredients,
    company,
    labelAcceptedDate: null,
    labelUrl: `https://ordspub.epa.gov/ords/pesticides/f?p=PPLS:102:::NO::P102_REG_NUM:${encodeURIComponent(labelReg)}`,
    altBrandNames,
    types,
    transferredFrom,
    source: data.date ? `EPA PPIS (${data.date})` : 'EPA PPIS'
  };
  if (transfer) {
    out.matchedBy = 'transfer';
    out.requestedRegNo = transfer.regNo;
    out.previousCompany = transfer.company;
    out.transferredDate = transfer.date;
  }
  return out;
}

function lookupReg(rawReg, customIndex) {
  const idx = customIndex || loadIndex();
  if (!idx) return null;
  const reg = normalizeRegQuery(rawReg);
  if (!reg) return { results: [], date: idx.data.date };
  const base = regBase(reg);
  const tryLookup = (r, isDist) => {
    let row = idx.byReg.get(r);
    if (!row && idx.data.transfers && idx.data.transfers[r]) {
      row = idx.byReg.get(idx.data.transfers[r]);
    }
    if (!row) return null;
    const item = hydrate(row, idx.data, r);
    if (isDist) item.distributorRegNo = reg;
    return item;
  };
  let hit = tryLookup(reg, false);
  if (!hit && base !== reg) hit = tryLookup(base, true);
  return { results: hit ? [hit] : [], date: idx.data.date };
}

function searchName(query, customIndex) {
  const idx = customIndex || loadIndex();
  if (!idx) return null;
  const q = String(query || '').trim().toLowerCase();
  if (q.length < 2) return { results: [], date: idx.data.date };
  const tokens = q.split(/\s+/).filter(Boolean);
  const matched = [];
  const seen = new Set();
  for (let i = 0; i < idx.searchable.length; i++) {
    const entry = idx.searchable[i];
    let ok = true;
    for (let t = 0; t < tokens.length; t++) {
      if (!entry.hay.includes(tokens[t])) { ok = false; break; }
    }
    if (ok) {
      seen.add(entry.row[0]);
      matched.push(hydrate(entry.row, idx.data, ''));
      if (matched.length >= 250) break;
    }
  }
  // Also include active-ingredient matches (e.g. "spinosad" -> Entrust SC) so
  // growers searching by chemical name find farm-ready end-use jugs, not just
  // technical barrels whose brand name happens to contain the chemical.
  if (matched.length < 250 && q.length >= 3) {
    for (let i = 0; i < idx.searchable.length; i++) {
      const entry = idx.searchable[i];
      if (seen.has(entry.row[0]) || !entry.aiHay) continue;
      let ok = true;
      for (let t = 0; t < tokens.length; t++) {
        if (!entry.aiHay.includes(tokens[t])) { ok = false; break; }
      }
      if (ok) {
        seen.add(entry.row[0]);
        matched.push(hydrate(entry.row, idx.data, ''));
        if (matched.length >= 250) break;
      }
    }
  }
  // If multi-token query matched nothing, fall back to the first meaningful token
  if (!matched.length && tokens.length > 1) {
    const first = tokens.find((t) => t.length >= 3) || tokens[0];
    for (let i = 0; i < idx.searchable.length; i++) {
      const entry = idx.searchable[i];
      if (entry.hay.includes(first)) {
        matched.push(hydrate(entry.row, idx.data, ''));
        if (matched.length >= 250) break;
      }
    }
  }
  const ranked = rankEpaResults(query, matched).slice(0, 25);
  return { results: ranked, date: idx.data.date };
}

module.exports = { loadIndex, lookupReg, searchName, INDEX_PATH };
