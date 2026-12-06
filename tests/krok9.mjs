// Sprawdza "Jak sprawdzisz" z kroku 9 (poprawka 1 z kontroli): bardzo długi wpis bez spacji nie rozpycha strony, ✕ zostaje na ekranie.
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
const base = `http://localhost:${srv.address().port}/`;
const REPO = '/repos/lagrup7-max/pilotaz-lista-zakupow';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, PUT' };
const dlugie = [
  { id: 'a', nazwa: 'A'.repeat(100), kupione: false, autor: 'lagrup7-max', data: '2026-12-06T10:00:00Z' },
  { id: 'b', nazwa: 'https://sklep.example.pl/' + 'produkt-'.repeat(9), kupione: true, autor: 'lagrup7-max', data: '2026-12-06T10:00:00Z' },
  { id: 'c', nazwa: 'mleko 2%', kupione: false, autor: 'lagrup7-max', data: '2026-12-06T10:00:00Z' },
];
const tekst = JSON.stringify({ wersja: 1, pozycje: dlugie }, null, 2);
const b = await chromium.launch();
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails.push(m); };
for (const szer of [320, 390]) {
  const ctx = await b.newContext({ viewport: { width: szer, height: 800 } });
  const pg = await ctx.newPage();
  await pg.route('https://api.github.com/**', route => {
    const req = route.request(); const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/user') return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: '{"login":"lagrup7-max"}' });
    if (u.pathname === REPO) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: '{"permissions":{"push":true}}' });
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json; charset=utf-8', body: tekst });
  });
  await pg.addInitScript(() => localStorage.setItem('zakupy.klucz', 'x'));
  await pg.goto(base);
  await pg.waitForSelector('#pozycje li:nth-child(3)');
  const w = await pg.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  ok(w.s <= w.c, `ekran ${szer} px: strona nie przesuwa się w bok (szerokość ${w.s} px)`);
  const usun = await pg.locator('#pozycje button.usun').evaluateAll(bs => bs.map(x => { const r = x.getBoundingClientRect(); return r.right; }));
  ok(usun.length === 3 && usun.every(r => r <= szer), `ekran ${szer} px: każdy ✕ na ekranie`);
  const nazwa = await pg.locator('#pozycje .nazwa').first().innerText();
  ok(nazwa === 'A'.repeat(100), `ekran ${szer} px: długa nazwa pokazana w całości (łamana, nie ucięta)`);
  const cb = await pg.locator('#pozycje input[type=checkbox]').evaluateAll(xs => xs.map(x => x.getBoundingClientRect().width));
  ok(cb.every(x => x >= 20), `ekran ${szer} px: pole odhaczenia nie jest ściśnięte`);
  await ctx.close();
}
await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
