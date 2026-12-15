# Pesticide Logger — Terms of Use, License & Privacy

_Last updated: 2026-12-15. Plain-English summary first; farmers are busy._

## The short version

- Your farm records belong to you and stay on your device. We never see them.
- A CSV you exported from a spreadsheet or another app is still your file.
  We do not upload it and we are not those other companies.
- This is paid software. Until checkout is live on a host, logging is not
  timed. Once checkout exists: a 30-day trial, then a license is required to
  keep logging new applications. Spray logs already saved stay on your
  device. You can review any year and export them after a trial or
  subscription ends. A license is for using the logger, not for keeping
  your records.
- This is a recordkeeping aid, **not legal advice** and **not a compliance guarantee**.
- The product label is the law. Your state agency has the final word.

## 1. What this software is (and is not)

Pesticide Logger helps you capture the application-record fields U.S. states
require, with citations and honest confidence levels. It:

- does **not** provide legal advice or determine legal compliance;
- does **not** replace Worker Protection Standard (40 CFR Part 170) employer
  duties;
- does **not** file California PUR, New York PRL, or any electronic reports;
- does **not** auto-fill label rates, REI, or PHI — you must read the label.

"Fields complete" means required fields are filled for your selected context.
It is a checklist result, not a certification. State datasets marked
`uncertain`, or private-applicator duty marked unverified, require
confirmation with your agency, and even `researched` entries can lag rule
changes.

## 2. Your data & privacy

- All farm records live in your browser (localStorage + IndexedDB) and any
  backup files **you** create. A full backup includes attached label/lot
  photos. There is no account and no server database.
- The app sends nothing anywhere, with two optional exceptions you trigger:
  EPA product lookups (via the stateless proxy) and weather fetches
  (U.S. National Weather Service, api.weather.gov — it receives the field
  pin's coordinates). Both send only the query, never your records.
- The field map loads imagery from USGS The National Map and street tiles
  from OpenStreetMap. Like any web map, those servers see which map tiles
  (the area) you view. Field boundaries and records are never sent.
- No analytics, no telemetry, no tracking. License keys are verified on your
  device.
- Because we hold no copy of your data, **we cannot recover it for you.**
  Use the backup tools. Losing your device without a backup means losing
  your records.

## 2a. Support (not data recovery)

Questions about restore, gather, or Add to Home Screen:
[practicalfarmtools@gmail.com](mailto:practicalfarmtools@gmail.com).
We still cannot recover your book. That email is how-to, not a cloud restore.

## 3. Files you bring from other software

You may import a CSV or backup **you** exported from a spreadsheet or from
another recordkeeping app. That file is your data. The chooser does not
name other products. Practical Farm Tools is not affiliated with, sponsored
by, or endorsed by other recordkeeping software, and this software is not
a substitute for theirs.

Import runs entirely on your device. The file is not uploaded to us. We do
not log into other companies’ software, scrape their sites, or copy their
databases, reports, or user interfaces. Imported rows are **drafts**. The
app does not mark them complete and does not invent rates, REI, or PHI.

## 4. License and trial

- Pesticide Logger is paid software. A 30-day trial unlocks the entire
  app with no card required; after the trial ends, a valid license key is
  required to keep logging new applications.
- A license key covers **one farm operation** across its own devices. Annual
  keys expire; perpetual keys do not. Keys are non-transferable but
  survive offline and do not phone home. Several phones can log; gather
  those files on one shop device when you want one book of record. An
  inspector packet is a snapshot you export — it does not freeze the live log.
- Your saved records are not deleted or modified when a trial ends or a key
  lapses — they remain in the browser's storage on your device. You can
  still review prior years and download a backup or CSV. Activating a
  valid license restores the ability to log new sprays.
- Refunds are handled by the payment processor per its policy.

## 5. Disclaimer of warranty & liability

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING FITNESS FOR A PARTICULAR PURPOSE. TO THE MAXIMUM EXTENT
PERMITTED BY LAW, THE AUTHORS ARE NOT LIABLE FOR ANY CLAIM, DAMAGES, FINES,
CROP LOSS, OR OTHER LIABILITY ARISING FROM USE OF THE SOFTWARE — INCLUDING
RELIANCE ON ITS COMPLIANCE FIELDS, DEADLINES, OR INTERVAL CALCULATIONS.
Recordkeeping obligations are yours. Verify requirements with your state
agency and always follow the product label.

## 6. Proprietary software & third-party components

Pesticide Logger, its source code, documentation, and state regulatory
compilations are proprietary commercial software — All Rights Reserved (see
the `LICENSE` file). A paid license key grants a non-transferable license for
one farm operation across its own devices; copying, redistributing, reselling,
self-hosting for others, or bypassing the license-key check is not permitted.

Bundled third-party open-source components in `vendor/` and `api/_vendor/`
(Leaflet, Tesseract.js, ZXing, pdf.js, Inter, and Outfit) remain governed by
their respective open-source licenses.
