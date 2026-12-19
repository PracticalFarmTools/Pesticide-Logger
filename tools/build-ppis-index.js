#!/usr/bin/env node
/* Compile EPA's official daily PPIS bulk ZIP archives (public domain) into a
 * compact, gzipped lookup index at api/_data/ppis-index.json.gz.
 *
 *   node tools/build-ppis-index.js
 *   node tools/build-ppis-index.js --from-dir /path/to/unzipped-ppis
 *
 * Zero npm dependencies: reads ZIP central directory using Node's built-in zlib.
 * Source: https://www.epa.gov/ingredients-used-pesticide-products/ppis-download-product-information-data
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PPIS_BASE = 'https://www3.epa.gov/pesticides/PPISdata/';
const USER_AGENT = 'PracticalFarmTools-PesticideLogger/2.3';
const OUT_PATH = path.join(__dirname, '..', 'api', '_data', 'ppis-index.json.gz');
const CANCELLED_CUTOFF_YEAR = 2015; // Keep recently cancelled jugs so old barn stock flags Cancelled.

const FILES = [
  'product',
  'formula',
  'chemname',
  'company',
  'alt_prod_nm',
  'prodxfer',
  'prodtype',
  'typename'
];

// Minimal pure-Node ZIP reader (handles standard store=0 and deflate=8 entries).
function unzipFirstFile(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Invalid ZIP: missing EOCD');
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (buf.readUInt32LE(cdOffset) !== 0x02014b50) throw new Error('Invalid ZIP: bad central directory');
  const method = buf.readUInt16LE(cdOffset + 10);
  const compSize = buf.readUInt32LE(cdOffset + 20);
  const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);
  if (buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) throw new Error('Invalid ZIP: bad local header');
  const nameLen = buf.readUInt16LE(localHeaderOffset + 26);
  const extraLen = buf.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + nameLen + extraLen;
  const slice = buf.subarray(dataStart, dataStart + compSize);
  if (method === 0) return slice;
  if (method === 8) return zlib.inflateRawSync(slice);
  throw new Error('Unsupported ZIP compression method: ' + method);
}

async function fetchPpisText(name, fromDir) {
  if (fromDir) {
    const txtPath = path.join(fromDir, name + '.txt');
    const raw = fs.readFileSync(txtPath);
    return { text: raw.toString('latin1'), lastModified: null };
  }
  const url = PPIS_BASE + name + '.zip';
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(30000)
  });
  if (!res.ok) throw new Error(`EPA PPIS ${name}.zip returned HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const text = unzipFirstFile(buf).toString('latin1');
  return { text, lastModified: res.headers.get('last-modified') || null };
}

function normRegFromKey(key11) {
  const c = parseInt(key11.slice(0, 6), 10);
  const p = parseInt(key11.slice(6, 11), 10);
  if (!Number.isFinite(c) || !Number.isFinite(p) || c <= 0 || p <= 0) return '';
  return `${c}-${p}`;
}

function fmtDateYmd(ymd) {
  if (!ymd || ymd === '00000000' || !/^\d{8}$/.test(ymd)) return null;
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  if (y < 1940 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const months = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[m - 1]} ${d}, ${y}`;
}

function fmtTransferDate(ymd) {
  if (!ymd || ymd === '00000000' || !/^\d{8}$/.test(ymd)) return null;
  return `${ymd.slice(4, 6)}/${ymd.slice(6, 8)}/${ymd.slice(0, 4)}`;
}

function cleanText(s) {
  return String(s || '')
    .replace(/[\x00-\x1F\x7F-\x9F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SIGNAL_MAP = { '1': 'Danger', '2': 'Warning', '3': 'Caution', '0': '' };

function makeInterner() {
  const map = new Map();
  const list = [];
  return {
    id(str) {
      const s = cleanText(str);
      if (!s) return -1;
      let idx = map.get(s);
      if (idx === undefined) {
        idx = list.length;
        map.set(s, idx);
        list.push(s);
      }
      return idx;
    },
    list
  };
}

function compilePpis(texts, ppisDate) {
  // 1. Company lookup (6-digit -> company name)
  const companiesByCode = new Map();
  for (const line of texts.company.split(/\r?\n/)) {
    if (line.length < 10) continue;
    const code = line.slice(0, 6);
    const name = cleanText(line.slice(6, 66));
    if (name) companiesByCode.set(code, name);
  }

  // 2. Chemical vocabulary (6-digit PC code -> preferred name)
  const chemByCode = new Map();
  for (const line of texts.chemname.split(/\r?\n/)) {
    if (line.length < 28) continue;
    const code = line.slice(0, 6);
    const pref = line.slice(-1);
    const name = cleanText(line.slice(26, -1));
    if (!name) continue;
    if (pref === 'Y' || !chemByCode.has(code)) {
      chemByCode.set(code, name);
    }
  }

  // 3. Product type names (2-digit -> type label)
  const typeByCode = new Map();
  for (const line of texts.typename.split(/\r?\n/)) {
    if (line.length < 3) continue;
    const code = line.slice(0, 2);
    const name = cleanText(line.slice(2));
    if (name) typeByCode.set(code, name);
  }

  // 4. Transfer graph (oldReg -> { to, date, oldCompCode })
  const xferOut = new Map();
  for (const line of texts.prodxfer.split(/\r?\n/)) {
    if (line.length < 32) continue;
    const fromKey = line.slice(0, 11);
    const toKey = line.slice(11, 22);
    const date = fmtTransferDate(line.slice(24, 32));
    const fromReg = normRegFromKey(fromKey);
    const toReg = normRegFromKey(toKey);
    if (!fromReg || !toReg || fromReg === toReg) continue;
    xferOut.set(fromReg, {
      fromReg,
      toReg,
      fromCompany: companiesByCode.get(fromKey.slice(0, 6)) || '',
      date
    });
  }

  // Resolve chained transfers (A -> B -> C) to final target while tracking history on target
  const xferHistoryOnTarget = new Map(); // targetReg -> [{ regNo, company, date }]
  const xferLookup = {}; // oldReg -> targetReg
  for (const [fromReg, edge] of xferOut) {
    let cur = edge.toReg;
    const seen = new Set([fromReg]);
    while (xferOut.has(cur) && !seen.has(cur)) {
      seen.add(cur);
      cur = xferOut.get(cur).toReg;
    }
    xferLookup[fromReg] = cur;
    let list = xferHistoryOnTarget.get(cur);
    if (!list) { list = []; xferHistoryOnTarget.set(cur, list); }
    list.push({ regNo: fromReg, company: edge.fromCompany, date: edge.date });
  }

  // 5. Products (all Active + cancelled >= CANCELLED_CUTOFF_YEAR)
  const keptKeys = new Set();
  const rawProducts = new Map(); // reg -> obj
  for (const line of texts.product.split(/\r?\n/)) {
    if (line.length < 103) continue;
    const key11 = line.slice(0, 11);
    const reg = normRegFromKey(key11);
    if (!reg) continue;
    const cancelYmd = line.slice(22, 30);
    const cancelled = cancelYmd !== '00000000';
    if (cancelled) {
      const cancelYear = Number(cancelYmd.slice(0, 4));
      if (!Number.isFinite(cancelYear) || cancelYear < CANCELLED_CUTOFF_YEAR) continue;
    }
    const regYmd = line.slice(14, 22);
    const sigCode = line.slice(13, 14);
    const name = cleanText(line.slice(32, 102));
    if (!name) continue;
    const rup = line.slice(102, 103) === 'T';
    const compCode = key11.slice(0, 6);
    keptKeys.add(key11);
    rawProducts.set(reg, {
      reg,
      name,
      cancelled,
      statusDate: fmtDateYmd(cancelled ? cancelYmd : regYmd),
      rup,
      signal: SIGNAL_MAP[sigCode] || '',
      company: companiesByCode.get(compCode) || '',
      ingredients: [],
      altNames: [],
      types: []
    });
  }

  // 6. Formulas (active ingredients + %)
  for (const line of texts.formula.split(/\r?\n/)) {
    if (line.length < 24) continue;
    const key11 = line.slice(0, 11);
    if (!keptKeys.has(key11)) continue;
    const reg = normRegFromKey(key11);
    const p = rawProducts.get(reg);
    if (!p) continue;
    const pc = line.slice(11, 17);
    const chemName = chemByCode.get(pc);
    if (!chemName) continue;
    const rawPct = parseInt(line.slice(17, 24), 10);
    const pct = Number.isFinite(rawPct) && rawPct > 0
      ? Math.round((rawPct / 10000) * 10000) / 10000
      : null;
    p.ingredients.push([chemName, pct]);
  }

  // 7. Alternate brand names
  for (const line of texts.alt_prod_nm.split(/\r?\n/)) {
    if (line.length < 81) continue;
    const key11 = line.slice(0, 11);
    if (!keptKeys.has(key11)) continue;
    const reg = normRegFromKey(key11);
    const p = rawProducts.get(reg);
    if (!p) continue;
    const alt = cleanText(line.slice(11, 81));
    if (!alt || alt.toUpperCase() === p.name.toUpperCase()) continue;
    if (p.altNames.length < 10 && !p.altNames.includes(alt)) p.altNames.push(alt);
  }

  // 8. Product types
  for (const line of texts.prodtype.split(/\r?\n/)) {
    if (line.length < 13) continue;
    const key11 = line.slice(0, 11);
    if (!keptKeys.has(key11)) continue;
    const reg = normRegFromKey(key11);
    const p = rawProducts.get(reg);
    if (!p) continue;
    const tName = typeByCode.get(line.slice(11, 13));
    if (tName && p.types.length < 6 && !p.types.includes(tName)) p.types.push(tName);
  }

  // 9. Intern strings & pack compact product tuples:
  // [reg, name, flags(bit0=cancelled,bit1=rup), sigIdx(0='',1=Caution,2=Warning,3=Danger),
  //  statusDate, compIdx, [[chemIdx, pct], ...], [typeIdx, ...], altNames, transfers]
  const compTab = makeInterner();
  const chemTab = makeInterner();
  const typeTab = makeInterner();
  const SIG_ENUM = { '': 0, Caution: 1, Warning: 2, Danger: 3 };

  const products = [];
  const activeTransfers = {};
  for (const [oldReg, targetReg] of Object.entries(xferLookup)) {
    if (rawProducts.has(targetReg)) activeTransfers[oldReg] = targetReg;
  }

  for (const p of rawProducts.values()) {
    const flags = (p.cancelled ? 1 : 0) | (p.rup ? 2 : 0);
    const compIdx = compTab.id(p.company);
    const ings = p.ingredients.map(([n, pct]) => [chemTab.id(n), pct]);
    const types = p.types.map((t) => typeTab.id(t)).filter((i) => i >= 0);
    const xfers = (xferHistoryOnTarget.get(p.reg) || []).map((t) => [
      t.regNo,
      compTab.id(t.company),
      t.date
    ]);
    products.push([
      p.reg,
      p.name,
      flags,
      SIG_ENUM[p.signal] || 0,
      p.statusDate || '',
      compIdx,
      ings,
      types,
      p.altNames.length ? p.altNames : 0,
      xfers.length ? xfers : 0
    ]);
  }

  // Keep Active products ahead of Cancelled so name-search candidate caps see all active hits first.
  products.sort((a, b) => (a[2] & 1) - (b[2] & 1));

  return {
    v: 1,
    date: ppisDate,
    counts: {
      total: products.length,
      active: products.filter((r) => !(r[2] & 1)).length,
      cancelled: products.filter((r) => !!(r[2] & 1)).length,
      transfers: Object.keys(activeTransfers).length
    },
    companies: compTab.list,
    chemicals: chemTab.list,
    types: typeTab.list,
    transfers: activeTransfers,
    products
  };
}

async function main() {
  const args = process.argv.slice(2);
  const fromIdx = args.indexOf('--from-dir');
  const fromDir = fromIdx >= 0 ? args[fromIdx + 1] : null;

  const texts = {};
  let latestMod = null;
  for (const name of FILES) {
    process.stdout.write(`Loading ${name}... `);
    const r = await fetchPpisText(name, fromDir);
    texts[name] = r.text;
    if (r.lastModified) {
      const d = new Date(r.lastModified);
      if (!isNaN(d) && (!latestMod || d > latestMod)) latestMod = d;
    }
    console.log(`${(r.text.length / 1024).toFixed(0)} KB`);
  }

  const ppisDate = (latestMod || new Date()).toISOString().slice(0, 10);
  const index = compilePpis(texts, ppisDate);
  const json = JSON.stringify(index);
  const gz = zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 9 });

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, gz);

  console.log(`\nWrote ${path.relative(process.cwd(), OUT_PATH)}`);
  console.log(`  PPIS date:  ${index.date}`);
  console.log(`  Products:   ${index.counts.total} (${index.counts.active} active, ${index.counts.cancelled} cancelled >= ${CANCELLED_CUTOFF_YEAR})`);
  console.log(`  Transfers:  ${index.counts.transfers}`);
  console.log(`  Tables:     ${index.companies.length} companies, ${index.chemicals.length} chemicals, ${index.types.length} types`);
  console.log(`  Raw JSON:   ${(json.length / 1024 / 1024).toFixed(2)} MB`);
  console.log(`  Gzipped:    ${(gz.length / 1024 / 1024).toFixed(2)} MB`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { compilePpis, unzipFirstFile, normRegFromKey, fmtDateYmd };
