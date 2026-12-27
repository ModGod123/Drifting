import { chromium } from 'playwright'; import http from 'http'; import fs from 'fs'; import path from 'path';
const R = path.resolve(import.meta.dirname, '..'), T = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' };
export const server = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; let f = u.startsWith('/three/') ? R + '/node_modules/three/' + u.slice(7) : u.startsWith('/test/') ? R + u : R + '/game' + u; fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); }); });
export async function open(url, o = {}) {
  await new Promise(r => server.listening ? r() : server.listen(8123, r));
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--no-sandbox'] });
  const c = await b.newContext({ viewport: { width: o.w || 1280, height: o.h || 720 } }), p = await c.newPage(); p.errs = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|swiftshader|GL Driver Message|ERR_|Failed to load resource/i.test(t)) { p.errs.push(t); if (p.errs.length < 12) console.log('[' + m.type() + ']', t.slice(0, 1500)); } } }); p.on('pageerror', e => { p.errs.push(String(e)); console.log('[pageerror]', e.stack?.slice(0, 700)); });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, r => { const f = R + '/node_modules/three/' + r.request().url().split(/three@[^/]+\//)[1]; r.fulfill({ path: f, contentType: 'text/javascript' }); }); await p.route(/fonts\.g/, r => r.abort());
  await p.goto('http://localhost:8123' + url); return { b, p, c };
}
