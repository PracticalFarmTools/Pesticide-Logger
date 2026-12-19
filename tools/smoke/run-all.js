#!/usr/bin/env node
/**
 * Runs the full browser E2E suite (smoke.js + features.js) against an
 * ephemeral local HTTP server serving the repo root.
 *
 *   cd tools/smoke && npm ci
 *   node tools/smoke/run-all.js
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip'
};

const server = http.createServer((req, res) => {
  let reqPath = (req.url || '/').split('?')[0];
  if (reqPath === '/') reqPath = '/index.html';
  const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '');
  const fullPath = path.join(ROOT, safePath);
  if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

function runScript(script, url) {
  return new Promise((resolve) => {
    console.log(`\n=== E2E: ${script} (${url}) ===`);
    const child = spawn(process.execPath, [path.join(__dirname, script)], {
      stdio: 'inherit',
      env: { ...process.env, SMOKE_URL: url }
    });
    child.on('exit', (code) => resolve(code == null ? 1 : code));
  });
}

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/`;
  let exitCode = 0;
  try {
    for (const script of ['smoke.js', 'features.js']) {
      const code = await runScript(script, url);
      if (code !== 0) {
        exitCode = code;
        break;
      }
    }
  } finally {
    server.close();
    process.exit(exitCode);
  }
});
