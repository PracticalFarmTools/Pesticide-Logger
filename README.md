# Pesticide Logger v2.9.60

**Offline-first pesticide record keeping for real farms.**
Part of the [Practical Farm Tools](https://github.com/PracticalFarmTools) suite. Licensed software with
a 30-day trial once checkout exists — see `PRICING.md`. While `BUY_URL` is
empty, logging stays open (beta / preview).

The public page (what to send a neighbor, inspector, or extension) is `start.html`.
Restore / catch-up / Add to Home Screen is `how.html` (no service worker).
On Vercel, `/` serves that page; the logger itself is `index.html` (also the PWA start URL).
Locally: `http://localhost:8000/start.html` then **Open the logger**.

## Canonical source

**This GitHub repository is the source of truth.** Production deployments must
be built from a committed Git revision; do not deploy uncommitted local or
scratch-directory code.

The previously deployed `practical-farm-tools-pesticide.vercel.app` source was
recovered into `archive/vercel-2026.1.0/` with a SHA-256 source manifest. It is
preserved for reference only. Reviewed features are ported into the maintained
application at the repository root.

## What it does

| Feature | Details |
|---|---|
| **Dynamic per-state / class spray log** | First-run asks **which record list this book uses** (My crop on my land vs this state’s commercial record list), then the log reshapes by state **and** class (`private` / `commercial` / `both`). Private duty is scoped (`required` / `none` / `uncertain`) so Iowa growers stay quiet and Maine growers still get that state’s private list. Conditional fields appear only when applicable. |
| **Honest completion status** | Badges say “Fields complete / Needs review / Incomplete” — not a legal determination. Related fields are not treated as interchangeable. Missing REI/PHI fails loud. Edits preserve frozen compliance state/class. |
| **In-cab workflow** | Compact Spray Log (log this spray vs past sprays), thumb tabs, Spray now, Duplicate last (same mix, time is now, compact rows), a sticky **Next** line that names one step at a time, Stamp weather on the toolbar, restage after save for the next field, Tank Mix jump from the log (calculator stays under More), **type-to-find** on the mix (name, EPA #, or active ingredient) with optional **Scan label** (photograph the EPA Reg. No.; barcode is secondary), recent-product chips, sticky large save buttons, and touch-friendly targets for phone/tablet use in the tractor. Optional cab glare enlarges type in the sun. Field mapper can go **full screen** to draw or look around. |
| **Audit trail & soft-delete** | Edits keep snapshot history. Deletes are soft (recoverable) with retention-aware prompts. |
| **Lot / batch + OMRI + PHI overrides** | Per-mix-row lot numbers, OMRI flags, and crop-specific REI/PHI overrides that beat library defaults. |
| **Commercial clocks** | Record-completion deadlines use `recordDeadline` units (`hours` / `calendarDays` / `businessDays` / `sameDay`). Customer-copy clocks only for researched copy duties (never invented). |
| **Tank-mix spray log** | One application can contain any number of products. Dashboard uses the mix's longest REI and PHI. |
| **Post–Part 110 framing** | USDA rescinded 7 CFR Part 110 (effective July 11, 2025). State pesticide acts, labels, and WPS control. |
| **REI / PHI tracking** | Label REI/PHI countdown for worker re-entry and harvest timing. |
| **Tank mix calculator** | Pick a field (or type the area), tank size, spray volume, multi-product rates, printable W-A-L-E worksheet. Opened from the log, it starts on the field you picked. |
| **Find REI & PHI in the label** | On the Vercel host, `/api/label` reads EPA's newest label PDF for the jug number and shows its REI and PHI sentences with page links, narrowed by crop. It never fills the boxes — the grower reads and types. |
| **Live EPA product lookup** | Official EPA PPLS identity/status import when the host provides `/api/epa`. Name search ranks whole-word matches first so short queries are not trapped by a longer substring. USB, GitHub Pages, and local servers have no lookup — type the jug number or Scan label. Rates, REI, and PHI stay label-entered. |
| **Field mapper** | Satellite corner tapping on USGS aerial imagery (The National Map and NAIP Plus — public domain; full-resolution NAIP loads at close zoom and on high-DPI screens) with geodesic acreage; boundaries stay local. **Add corners** is a toggle so dragging a handle or the amber forecast pin does not drop extra points. Tap a field line to insert a corner; tap the first corner to close. Saved rings show last spray / REI / PHI. **Fit all fields** when two or more rings exist. First open zooms toward the farm state, not CONUS. |
| **Farm scale** | Same app for two tunnels or 150 named sites. Search appears on Fields/Products at 8+ rows; long pickers get a type-filter; Spray Log can default to this season on a long history — **Show prior years** is there for every farm size that has older logs. Optional field groups only if you actually named two. |
| **Weather auto-fill** | U.S. National Weather Service (public domain, no key): the nearest station’s latest report for wind, temperature, sky/humidity at the field’s forecast pin (or GPS if you are logging on-site). The stamp names the station and distance (e.g. `NWS KAUG, 1 mi`); with no fresh report it falls back to the NWS forecast grid and says so. |
| **Inspection output** | Print/PDF, CSV, **state compliance pack** (JSON with citation, field matrix, due/copy status, audit history), a **signed inspector HTML packet** from Reports (Home keeps the jump on larger farms — a snapshot, not a lock on the live log), and a **certifier/buyer packet** for organic & GAP audits. Reports stay under More. |
| **Crew & gather** | Optional crew list suggests names on the log (you can still type any name). Cab phones **send a file** as soon as this device has sprays the shop has not received (Share / AirDrop, or a connected shop file). The shop tablet **brings them in**. Newest edits win; the other version stays in History. Same-named fields/products can be combined or kept both. Optional device role (cab / shop / solo) so send nag and gather hint match the phone you are holding. |
| **Inspector view & REI board** | Optional shop view hides editing so you can hand the tablet over — Exit anytime, optional PIN, farm name recovers a forgotten PIN. **Print today’s REI board** for the shop door (not the official WPS sign). **Print WPS application info** (English/Spanish): the 40 CFR 170.311(b) facts for every spray still inside its display window, from the records already entered — not WPS compliance software. |
| **Spray window outlook** | Glance rows (Go / Wait / No) at each field’s map pin — not the phone’s GPS. Tap a field for the next 12 hours, then Details for the 48-hour chart. Hours come from the NWS forecast grid (~2.5 km) for the pin; stale data is labeled and cannot be used as a go/no-go for a trip. Planning guidance — the label still rules. |
| **Photos & barcode** | Attach label/lot/condition photos to records (device-local). **Scan label** on the mix photographs the EPA Reg. No. line (Tesseract, on-device). **Scan barcode** is secondary: live camera on Android Chrome, still photo on iPhone (ZXing). Review before the mix row changes. Rate stays open so you type it from the label. |
| **OCR label scanning** | Photograph the EPA Reg. No. on the panel. Works on iPhone and Android via the native camera. A ~7MB text reader downloads in the background after first visit, then scans work offline. The match is verified through the same live EPA lookup as manual search before anything is saved. Rates, REI, and PHI are never read from the photo. |
| **REI posting & reminders** | Bilingual DO NOT ENTER / NO ENTRE posting sheet from any active REI, plus opt-in browser notifications when REI clears or PHI dates arrive. |
| **CSV import** | Bring a CSV **you** already have from a spreadsheet or another spray-log app. One chooser; columns are mapped from headers. Rows land as drafts on this device — nothing is uploaded. Imports never invent REI, PHI, or rates. We are not affiliated with the software you exported from. |
| **Spanish, French & Brazilian Portuguese** | Language control on the public pages (`start.html`, inspector, extension, `how.html`), first-run, and Settings. Same stored language for the trial wall and the logger. Printed REI posting stays English/Spanish (DO NOT ENTER / NO ENTRE). |
| **Clerk tools paper cannot keep** | Home names keep-until year, incomplete, and overdue. Reports prints a **season binder** (not an agency form). CSV import says drafts are incomplete on purpose. |
| **Celsius & metric reference** | Spray records stay US customary. The log shows °C next to stored °F; tank-mix results add a conversion reference (ha, L, L/ha, mL). CSV and inspector packs still use Fahrenheit and gallons. |
| **Smarter backup merge** | Newest `updatedAt` wins; audit histories union; trial start and license key merge conservatively (earliest trial wins, local key kept). Device nicknames stay per-device. A full backup is one JSON file with the farm file **and** attached JPEG photos. Older record-only backups still restore; the app says so if photos are missing. |
| **Chemical shed inventory** | Voluntary on-hand tracking under Products → Shed inventory. Derived from purchases, physical counts, other outs (spill/return/disposal), and logged sprays (nothing written at spray time so multi-device merges never double-subtract). Lot buckets, reorder points, printable/shareable reorder list, and year-end inventory CSV/print. |
| **Season limits & resistance rotation** | Label-typed season max per acre or 1,000 sq ft, max applications, minimum retreat days, max consecutive sprays, and FRAC/IRAC/HRAC/WSSA resistance groups. Warns before save and on work orders; never blocks compliance or fills values from EPA. |
| **Spray work orders** | Build a tank-mix plan in the shop, export a merge-only `.json` work order to the cab phone, and tap its chip on Spray Log to pre-fill field and mix. Only the applicator’s Save creates an official spray record; sticky merge marks the order done back at the shop. |
| **Sensitive-site pins** | Pin beehives, organic neighbors, wells, water, schools, or residences on the field map. Spray Log warns when recorded wind blows downwind (±45° cone) within the configured alert distance (¼, ½, or 1 mi) and offers one-tap **Add to note**. |
| **Buyer PHI-cleared sheet** | Reports → **Print PHI sheet for a harvest**: pick crop, fields, harvest date, and lot label. Lists sprays inside or reaching into the season and marks Cleared only when every product row has a PHI ≤ harvest date (missing PHI flags Unknown). |
| **Shop wall screen** | Full-viewport live REI board from Home → **Wall screen** with Screen Wake Lock, fullscreen support, 60 s + expiry auto-refresh, and last-gather honesty timestamp. |
| **Offline-first PWA** | Installable; core logging works with no connectivity after first load. |

## Compliance scope (read this)

This app aims for **complete application recordkeeping field coverage** across
all 50 states based on researched state statutes, rules, and agency guidance
(matrix edition: 2026-09-24; each state also has a `reviewedAt` date in
`laws/XX.json`). Settings and Home show last-checked and **check-again-by**
dates, and warn if a state is older than 12 months — that warning does not
change completeness badges. Home also names dataset holes (uncertain
verification, unverified private duty). The schema still allows `partial`;
this edition has none.

To update one state's rule after a legal change, edit only `laws/XX.json`
and run `node tools/bundle-state-laws.js`. See `laws/README.md`. What to
work on next (citation hygiene, hasher, holes): `docs/state-maintainer-playbook.md`.
`node tools/watch-citations.js` hashes `--watch-list` URLs on this machine
($0, no GitHub Action, no scrape-to-JSON). `--summary` prints counts only; `--diff XX` shows what changed in a citation since the last run.
A human still `--stamp`s.
Go-live order (card → origin → merchant → `BUY_URL`): `docs/owner-next.md`.
Do not change the app scripts or `compliance.js` for a citation or field-list edit.

**It does:**

- Capture and validate the record fields each state requires (when known)
- Show agency, citation, retention years, last-checked / check-again-by dates, and source verification status
- Mark incomplete records and block complete-save under strict mode
- Export complete field sets for inspections and backups
- Surface completion / customer-copy clocks as guidance from state rules

**It does not:**

- Replace Worker Protection Standard (40 CFR Part 170) employer duties
  (central posting, SDS availability, training, AEZ, etc.)
- File California PUR / CalAgPermits, New York PRL, or other electronic reports
- Guarantee legal advice or inspectable perfection for every license class nuance
- Auto-fill crop-specific rates, REI, or PHI from EPA (the label is the law)

States marked `uncertain` in Settings, or with unverified private-applicator
duty, need grower confirmation with the state agency. Always follow the product
label.

## $0 overhead

- **No record backend.** Farm records live in IndexedDB on this device.
  localStorage is a boot cache so a return visit can paint without waiting.
  Photos stay in a separate IndexedDB store and are packed into the JSON
  backup file as JPEG data URLs so a restore on another device keeps them.
- **Two optional lookup functions.** `api/epa.js` proxies official EPA PPLS
  queries (no CORS on EPA); `api/label.js` reads label text from EPA's PDFs. It stores no farm data. That route only exists on
  a host that runs the serverless function (the Vercel deployment). GitHub
  Pages, a USB copy, and `python3 -m http.server` have no `/api/epa` — use the
  product library, Scan label / Scan barcode, or type the EPA number yourself.
- **No build step.** No npm, no framework.
- **Static hosting.** GitHub Pages (static core) or Vercel (`vercel.json` included).
  Serve over `http://localhost` when testing so the service worker can cache.

## Pricing & licensing

Pesticide Logger is paid software. Every feature is included — there are no unpaid
tiers or feature-gated upgrades. While checkout is empty, logging stays open
(beta). Once Buy is set, a 30-day trial unlocks the entire app with no card
required; after that, a license is required to keep using it. Licensing is
fully offline — ECDSA-signed keys verified on-device, no license server, no
telemetry. The sale price is set at checkout and is not shown in the app.
See `PRICING.md` for the model and `tools/` for the owner's
key-signing workflow.

## Running locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

That static server has no `/api/epa`. Core logging still works; EPA name search
shows the host-missing copy. The public page is `http://localhost:8000/start.html`.
To exercise live PPLS ranking locally:

```bash
node tools/dev-server.js
# open http://localhost:8080
node tools/live-epa-rank.js 'pyganic 5.0' Cease Star
```

## Checks

```bash
for f in app*.js; do node --check "$f"; done
node tests/app-source.test.js
node --check state_pesticide_laws.js
node --check deadline.js
node --check license.js
node --check label-ocr.js
node --check epa-rank.js
node --check label-text.js
node --check api/label.js
node --check backup-merge.js
node --check backup-pack.js
node --check spray-window.js
node --check nws-weather.js
node --check store.js
node --check compliance.js
node --check camera-scan.js
node --check farm-scale.js
node --check farm-file.js
node --check mix-calc.js
node --check season-limits.js
node --check shed.js
node --check work-order.js
node --check csv-import.js
node --check field-map.js
node --check units.js
node --check i18n.js
node --check sw.js
node tests/compliance.test.js
node tests/state-laws.test.js
node tests/license.test.js
node tests/label-ocr.test.js
node tests/epa-rank.test.js
node tests/backup-merge.test.js
node tests/backup-pack.test.js
node tests/epa-proxy.test.js
node tests/label-text.test.js
node tests/label-proxy.test.js
node tests/dev-server.test.js
node tests/spray-window.test.js
node tests/nws-weather.test.js
node tests/store.test.js
node tests/compliance-engine.test.js
node tests/camera-scan.test.js
node tests/farm-scale.test.js
node tests/farm-file.test.js
node tests/i18n.test.js
node tests/units.test.js
node tests/mix-calc.test.js
node tests/season-limits.test.js
node tests/shed.test.js
node tests/work-order.test.js
node tests/csv-import.test.js
node tests/field-map.test.js
node tests/start.test.js
node tests/watch-citations.test.js
```

Browser smoke test (maintainer tooling in `tools/smoke/`, its own lockfile; the app
itself still has no npm). Phone viewport, fresh profile, iPhone Safari user agent:
start page → Maine → first run → product with brand + EPA # only → strict refusal
names REI with an unobstructed Missing chip → AI chip opens the product editor →
Fields complete → Products Edit on screen → Safari storage banner → inspector packet
carries the ME citation. A failure blocks a release tag.

```bash
(cd tools/smoke && npm ci)
python3 -m http.server 8000 &
node tools/smoke/smoke.js   # CHROME_PATH=/path/to/chrome, SMOKE_SHOTS=dir for screenshots
```

## Intentional non-goals

These are scope boundaries, not unfinished work:

- Worker Protection Standard employer duties (posting, training, AEZ, SDS)
- California PUR / CalAgPermits or New York PRL electronic filing
- Holiday-aware government calendars (business days = Mon–Fri only)
- Auto-filled rates / REI / PHI from EPA (label remains authoritative)
- In-app Buy / checkout until a merchant URL is set on `BUY_URL`

## Files

```
index.html                 App shell (the logger)
start.html                 Public page — state picker, packet story, who this is for
how.html                   Restore, catch up, Add to Home Screen (no service worker)
inspector.html             One-pager to forward to an inspector
extension.html             One-pager for extension / crop consultants
start.js                   State-picker logic for the public page
onepager.js                Print button for the one-pagers
styles.css                 Theme + print stylesheet
app.js                     UI core: storage, helpers, tab nav (loads first)
app-*.js                   UI by area: settings, products (EPA), fields, log,
                           label finder, dashboard, calculator, reports, sync, shed, plans,
                           map, reminders, photos, weather, license, boot (loads last). Plain
                           scripts sharing one global scope; order is index.html
mix-calc.js                Tank-mix / rate math (acres, gal, product amounts)
season-limits.js           Label-typed season max, retreat interval, and FRAC/IRAC/HRAC/WSSA rotation warnings
shed.js                    Voluntary chemical shed inventory math (purchases, counts, sprays, lots, reorder)
work-order.js              Merge-only work-order file builder and inspector
csv-import.js              Spreadsheet parse + draft-record builder
field-map.js               Geodesic field-ring area and perimeter
store.js                   IndexedDB-primary farm persistence (localStorage is a boot cache)
compliance.js              Recordkeeping completion / interval helpers
camera-scan.js             Camera / still-photo / OCR scan path
deadline.js                Record / customer-copy deadline math
backup-merge.js            Conservative trial/license merge for backup restore
backup-pack.js             Farm JSON + JPEG photo pack/inspect for full backups
spray-window.js            Per-field spray-window scoring, cache isolation
nws-weather.js             NWS api.weather.gov parsing (grid → hourly rows, stations, observations)
farm-scale.js              Find/pick/window helpers so the same UI fits 2 fields and 150 sites
farm-file.js               Crew, gather/merge receipt, signed inspector HTML, REI board, WPS info sheet
license.js                 Offline license verification (WebCrypto)
state_pesticide_laws.js    Generated 50-state runtime matrix (do not edit by hand)
laws/                      One JSON file per state — edit here for legal changes
api/epa.js                 Stateless Vercel proxy to official EPA PPLS (live-first with weekly bundled EPA PPIS fallback)
api/_ppis.js               Fast local reader for the weekly bundled EPA PPIS index (`api/_data/ppis-index.json.gz`)
api/label.js               Reads REI/PHI sentences from EPA label PDFs (never numbers to store)
api/_lib.js                Shared EPA fetch, rate limit, and text helpers for api/
api/_vendor/pdfjs/         pdf.js 5.4 (Apache-2.0), server only — never precached
label-text.js              Label text → REI/PHI sentences, crop filter — pure functions
tools/                     License signing (`--mail` delivery letter) + `bundle-state-laws.js` + citation hasher
docs/owner-next.md         Owner go-live checklist (not a deploy)
vendor/leaflet/            Leaflet 1.9.4 (vendored)
vendor/fonts/              Inter latin WOFF2 (SIL OFL, app-shell precache)
label-ocr.js               Label-photo text parsing (EPA reg #, signal word) — pure functions
epa-rank.js                Rank EPA name-search hits; jug-style fallback when PPLS consecutive search is empty
vendor/tesseract/          Tesseract.js 7.0.0 OCR engine (vendored, lazy-loaded)
vendor/zxing/              ZXing barcode decoder for iPhone still-photo scans (vendored, lazy-loaded)
sw.js                      Service worker
manifest.json              PWA manifest
PRICING.md                 Business model: paid-only, 30-day trial, annual or perpetual keys
tests/                     Node regression checks (no npm)
docs/                      Product blueprints (spray window, farm scale, stay-in-lane, 50-state research + keep-current, cab scan / EPA ranking / tank mix)
archive/vercel-2026.1.0/   Historical recovered deployment (reference only)
```

## License

Proprietary commercial software — All Rights Reserved (see `LICENSE` and
`TERMS.md` §6). Use of the application after the 30-day evaluation trial
requires a valid paid license key issued by Practical Farm Tools. Bundled
third-party open-source components in `vendor/` and `api/_vendor/` remain
under their respective open-source licenses.
