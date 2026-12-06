// Sprawdza "Jak sprawdzisz" z kroku 1: tytuł, manifest, ikony (w tym iOS), brak zewnętrznych skryptów.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const types = { '.html':'text/html', '.webmanifest':'application/manifest+json', '.png':'image/png', '.js':'text/javascript', '.css':'text/css' };
const srv = http.createServer((q, r) => {
  let p = path.join(root, q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, {'content-type': types[path.extname(p)] || 'application/octet-stream'}); r.end(d); } });
}).listen(0);
const base = `http://localhost:${srv.address().port}`;
const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 390, height: 800 } });
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails.push(m); };
await pg.goto(base + '/');
ok((await pg.title()) === 'Lista zakupów', 'tytuł karty = "Lista zakupów"');
ok(await pg.locator('h1', { hasText: 'Lista zakupów' }).count() === 1, 'nagłówek "Lista zakupów" widoczny');
ok(await pg.locator('script[src]:not([src^="app.js?v="])').count() === 0, 'brak zewnętrznych skryptów');
const mHref = await pg.getAttribute('link[rel=manifest]', 'href');
ok(!!mHref, 'link do manifestu');
const m = await (await fetch(new URL(mHref, base + '/'))).json();
ok(m.name === 'Lista zakupów' && m.display === 'standalone', 'manifest: nazwa i tryb standalone');
ok(m.icons?.some(i => i.sizes === '192x192') && m.icons?.some(i => i.sizes === '512x512'), 'manifest: ikony 192 i 512');
for (const i of m.icons || []) { const r = await fetch(new URL(i.src, base + '/')); ok(r.status === 200, 'ikona ' + i.src); }
const ati = await pg.getAttribute('link[rel=apple-touch-icon]', 'href');
ok(!!ati && (await fetch(new URL(ati, base + '/'))).status === 200, 'ikona iOS (apple-touch-icon)');
ok(/wersja \d+/.test(await pg.locator('footer').innerText()), 'numer wersji w stopce');
await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
