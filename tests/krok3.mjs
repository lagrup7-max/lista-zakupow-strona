// Sprawdza "Jak sprawdzisz" z kroku 3: lista z polskimi znakami, "Odśwież" pobiera aktualną wersję (GitHub podstawiony).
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
const b = await chromium.launch();
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const REPO = '/repos/lagrup7-max/pilotaz-lista-zakupow';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

const stan = { lista: null, tryb: 'ok', odczyty: [] };
const L = (...n) => ({ wersja: 1, pozycje: n.map((nazwa, i) => ({ id: 'p' + (i + 1), nazwa, kupione: false, autor: 'jan', data: '2026-12-06' })) });
async function nowaStrona() {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  const pg = await ctx.newPage();
  await pg.route('https://api.github.com/**', route => {
    const req = route.request(); const u = new URL(req.url());
    const json = (s, o) => route.fulfill({ status: s, contentType: 'application/json; charset=utf-8', headers: CORS, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/user') return json(200, { login: 'jan' });
    if (u.pathname === REPO) return json(200, { permissions: { push: true } });
    if (u.pathname === REPO + '/contents/dane/lista.json') {
      stan.odczyty.push({ accept: req.headers()['accept'], ref: u.search });
      if (stan.tryb === '401') return json(401, { message: 'Bad credentials' });
      if (stan.tryb === 'siec') return route.abort('failed');
      if (stan.tryb === 'zepsuty') return route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: 'to nie jest json' });
      // surowa treść w UTF-8 (jak Accept: application/vnd.github.raw+json)
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/vnd.github.raw+json; charset=utf-8' }, body: Buffer.from(JSON.stringify(stan.lista), 'utf8') });
    }
    return json(404, {});
  });
  await pg.goto(base);
  await pg.evaluate(() => localStorage.setItem('zakupy.klucz', 'ghp_dobry')); await pg.reload();
  await pg.waitForSelector('text=Połączono jako jan');
  return { ctx, pg };
}
const pozycje = pg => pg.locator('#pozycje li').allInnerTexts();

// 1. Lista z polskimi znakami
stan.lista = L('żółty ser', 'mleko 2%', 'pomidory <b>koktajlowe</b>'); stan.tryb = 'ok';
{
  const { ctx, pg } = await nowaStrona();
  await pg.waitForSelector('#pozycje li');
  const t = await pozycje(pg);
  ok(t.length === 3, 'widać 3 pozycje (jest ' + t.length + ')');
  ok(t.some(x => x.includes('żółty ser')), 'polskie znaki bez krzaczków: "żółty ser"');
  ok(t.some(x => x.includes('<b>koktajlowe</b>')) && await pg.locator('#pozycje b').count() === 0, 'nazwa pozycji jako zwykły tekst (znaczniki HTML nie działają)');
  ok(t.some(x => x.includes('jan')), 'przy pozycji widać autora');
  ok(await pg.locator('#odswiez').isVisible(), 'jest przycisk "Odśwież"');
  ok(/wersja \d+/.test(await pg.locator('footer').innerText()), 'stopka: numer wersji');
  ok(stan.odczyty.every(o => /raw/.test(o.accept || '')), 'odczyt surowej treści (Accept: raw)');
  // 2. Odśwież pobiera aktualną wersję
  stan.lista = L('żółty ser', 'mleko 2%', 'pomidory <b>koktajlowe</b>', 'chleb żytni');
  const przed = stan.odczyty.length;
  await pg.click('#odswiez'); await pg.waitForSelector('text=chleb żytni');
  ok((await pozycje(pg)).length === 4, '"Odśwież" pokazuje nową pozycję bez przeładowania strony');
  ok(stan.odczyty.length === przed + 1, '"Odśwież" robi nowy odczyt z GitHub');
  const cache = await pg.evaluate(async () => { const e = performance.getEntriesByType('resource').filter(r => r.name.includes('lista.json')); return e.length; });
  ok(cache >= 2, 'każdy odczyt idzie do sieci (bez pamięci podręcznej): ' + cache);
  // 3. Błąd sieci przy odświeżaniu: stara lista zostaje, jest komunikat
  stan.tryb = 'siec'; await pg.click('#odswiez'); await pg.waitForSelector('text=Bez połączenia');
  ok((await pozycje(pg)).length === 4, 'brak sieci: ostatnia lista zostaje na ekranie');
  // 4. Zepsuty plik
  stan.tryb = 'zepsuty'; await pg.click('#odswiez'); await pg.waitForSelector('text=Nie udało się odczytać listy');
  ok(true, 'zepsuty plik listy: czytelny komunikat'); 
  // 5. Klucz wygasł przy odświeżaniu
  stan.tryb = '401'; await pg.click('#odswiez'); await pg.waitForSelector('text=Klucz wygasł');
  ok(await pg.locator('#klucz').isVisible() && await pg.locator('#pozycje li').count() === 0, 'klucz wygasł przy odświeżaniu: wraca logowanie, lista znika');
  await ctx.close();
}
// 6. Pusta lista
stan.lista = { wersja: 1, pozycje: [] }; stan.tryb = 'ok';
{
  const { ctx, pg } = await nowaStrona(); await pg.waitForSelector('text=Lista jest pusta'); ok(true, 'pusta lista: napis "Lista jest pusta"'); await ctx.close();
}
await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
