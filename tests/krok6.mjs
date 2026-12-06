// Sprawdza "Jak sprawdzisz" z kroku 6: usuwanie pozycji (z potwierdzeniem) i "Wyczyść kupione".
// GitHub podstawiony: pamięta plik i jego sha; zapis ze starym sha dostaje 409, jak w prawdziwym API.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, PUT' };

const gh = { tekst: '', sha: '', zapisy: [], odrzucone: 0, tryb: 'ok', przedZapisem: null };
function ustaw(obj) { gh.tekst = JSON.stringify(obj, null, 2) + '\n'; gh.sha = crypto.createHash('sha1').update(gh.tekst).digest('hex'); }
const plik = () => JSON.parse(gh.tekst);
const start = () => ustaw({ wersja: 1, pozycje: [
  { id: 'p1', nazwa: 'mleko 2%', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' },
  { id: 'p2', nazwa: 'chleb żytni', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' },
  { id: 'p3', nazwa: 'żółty ser', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' },
  { id: 'p4', nazwa: 'masło', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' } ] });
const stan = id => plik().pozycje.find(p => p.id === id);

async function telefon(login) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  const pg = await ctx.newPage();
  await pg.route('https://api.github.com/**', async route => {
    const req = route.request(); const u = new URL(req.url()); const m = req.method();
    const json = (s, o) => route.fulfill({ status: s, contentType: 'application/json; charset=utf-8', headers: CORS, body: JSON.stringify(o) });
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (u.pathname === '/user') return json(200, { login });
    if (u.pathname === REPO) return json(200, { permissions: { push: true } });
    if (u.pathname === REPO + '/contents/dane/lista.json') {
      if (gh.tryb === 'siec') return route.abort('failed');
      if (m === 'GET') {
        if (/raw/.test(req.headers()['accept'] || '')) return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/vnd.github.raw+json; charset=utf-8' }, body: Buffer.from(gh.tekst, 'utf8') });
        return json(200, { sha: gh.sha, encoding: 'base64', content: Buffer.from(gh.tekst, 'utf8').toString('base64').replace(/(.{60})/g, '$1\n') });
      }
      if (m === 'PUT') {
        if (gh.tryb === '401') return json(401, { message: 'Bad credentials' });
        if (gh.przedZapisem) { const f = gh.przedZapisem; gh.przedZapisem = null; f(); }
        const body = JSON.parse(req.postData());
        if (body.sha !== gh.sha) { gh.odrzucone++; return json(409, { message: 'does not match' }); }
        gh.tekst = Buffer.from(body.content, 'base64').toString('utf8');
        gh.sha = crypto.createHash('sha1').update(gh.tekst).digest('hex');
        gh.zapisy.push(body.message);
        return json(200, { content: { sha: gh.sha }, commit: { sha: 'c' + gh.zapisy.length } });
      }
    }
    return json(404, {});
  });
  await pg.goto(base);
  await pg.evaluate(() => localStorage.setItem('zakupy.klucz', 'ghp_test')); await pg.reload();
  await pg.waitForSelector('text=Połączono jako ' + login);
  await pg.waitForSelector('#pozycje li');
  return { ctx, pg };
}
const wiersz = (pg, nazwa) => pg.locator('#pozycje li', { hasText: nazwa });
const czeka = pg => pg.waitForFunction(() => !document.querySelector('#pozycje input:disabled, #pozycje button:disabled, #wyczysc:disabled'));
const ids = () => plik().pozycje.map(p => p.id).join(',');
let dialogi = []; let odp = true;
const podepnij = pg => pg.on('dialog', d => { dialogi.push(d.message()); odp ? d.accept() : d.dismiss(); });

start();
const a = await telefon('jan'); podepnij(a.pg);
const c = await telefon('ania');
// 1. Usuwanie z potwierdzeniem: "Anuluj" nic nie zmienia
ok(await wiersz(a.pg, 'masło').locator('button.usun').count() === 1, 'przy pozycji jest przycisk usuwania');
odp = false; dialogi = [];
await wiersz(a.pg, 'masło').locator('button.usun').click();
await a.pg.waitForTimeout(400);
ok(dialogi.length === 1 && dialogi[0].includes('masło'), 'pyta o potwierdzenie z nazwą pozycji: ' + dialogi[0]);
ok(ids() === 'p1,p2,p3,p4' && gh.zapisy.length === 0, 'anulowanie: nic nie usunięto, brak zapisu');
// 2. Potwierdzenie usuwa tylko tę pozycję
odp = true;
await wiersz(a.pg, 'masło').locator('button.usun').click();
await a.pg.waitForFunction(() => !document.body.innerText.includes('masło'));
ok(ids() === 'p1,p2,p3', 'usunięto tylko "masło" (p4), reszta i identyfikatory bez zmian');
ok(gh.zapisy.length === 1 && gh.zapisy[0].includes('masło'), 'jeden zapis z nazwą: ' + gh.zapisy[0]);
ok(await wiersz(a.pg, 'mleko').count() === 1, 'na ekranie pozostałe pozycje są');
// 3. Wyczyść kupione
await wiersz(a.pg, 'mleko').locator('input[type=checkbox]').click(); await czeka(a.pg);
await wiersz(a.pg, 'chleb').locator('input[type=checkbox]').click(); await czeka(a.pg);
ok(await a.pg.locator('#wyczysc').isVisible(), 'jest przycisk "Wyczyść kupione"');
odp = false; dialogi = []; const z0 = gh.zapisy.length;
await a.pg.click('#wyczysc'); await a.pg.waitForTimeout(400);
ok(dialogi.length === 1 && /2/.test(dialogi[0]), 'pyta o potwierdzenie z liczbą pozycji: ' + dialogi[0]);
ok(gh.zapisy.length === z0 && ids() === 'p1,p2,p3', 'anulowanie: nic nie usunięto');
odp = true;
await a.pg.click('#wyczysc');
await a.pg.waitForFunction(() => document.querySelectorAll('#pozycje li').length === 1);
ok(ids() === 'p3', 'zniknęły tylko 2 kupione, została niekupiona "żółty ser" (p3)');
ok(await a.pg.locator('#wyczysc').isHidden() || await a.pg.locator('#wyczysc').isDisabled(), 'bez kupionych przycisk "Wyczyść kupione" jest schowany albo nieaktywny');
// 4. Konflikt: ania odhaczyła nową pozycję tuż przed czyszczeniem jana: jej pozycja nie ginie, a nieodhaczona zostaje
{ const f = plik(); f.pozycje.push({ id: 'p5', nazwa: 'jajka', kupione: false, autor: 'ania', data: '2026-12-06' }); ustaw(f); }
await a.pg.click('#odswiez'); await a.pg.waitForSelector('text=jajka');
await wiersz(a.pg, 'żółty ser').locator('input[type=checkbox]').click(); await czeka(a.pg);
gh.przedZapisem = () => { const f = plik(); f.pozycje.find(p => p.id === 'p5').kupione = true; f.pozycje.push({ id: 'p6', nazwa: 'kawa', kupione: false, autor: 'ania', data: '2026-12-06' }); ustaw(f); };
const o0 = gh.odrzucone;
await a.pg.click('#wyczysc');
await a.pg.waitForFunction(() => !document.body.innerText.includes('żółty ser'));
ok(gh.odrzucone === o0 + 1, 'konflikt wystąpił (1 zapis odrzucony)');
ok(ids() === 'p6', 'po ponowieniu znikają kupione (ser i jajka od ani), nowa "kawa" od ani zostaje');
// 5. Usunięcie pozycji, której kto inny już nie ma: bez błędu
{ const f = plik(); f.pozycje.push({ id: 'p7', nazwa: 'ryż', kupione: false, autor: 'x', data: '2026-12-06' }); ustaw(f); }
await a.pg.click('#odswiez'); await a.pg.waitForSelector('text=ryż');
{ const f = plik(); f.pozycje = f.pozycje.filter(p => p.id !== 'p7'); ustaw(f); }
await wiersz(a.pg, 'ryż').locator('button.usun').click();
await a.pg.waitForFunction(() => !document.body.innerText.includes('ryż'));
ok(ids() === 'p6' && !(await a.pg.locator('#info-listy').innerText()).includes('Nie udało'), 'pozycja już usunięta: lista się odświeża, bez komunikatu o błędzie');
// 6. Drugi telefon po Odśwież widzi to samo
await c.pg.click('#odswiez'); await c.pg.waitForFunction(() => document.querySelectorAll('#pozycje li').length === 1);
ok(await wiersz(c.pg, 'kawa').count() === 1, 'drugi telefon po Odśwież: tylko "kawa"');
// 7. Brak sieci: komunikat, pozycja zostaje
gh.tryb = 'siec'; await wiersz(a.pg, 'kawa').locator('button.usun').click();
await a.pg.waitForSelector('text=Brak połączenia');
ok(await wiersz(a.pg, 'kawa').count() === 1 && ids() === 'p6', 'brak sieci: pozycja zostaje');
// 8. Klucz wygasł
gh.tryb = '401'; await wiersz(a.pg, 'kawa').locator('button.usun').click();
await a.pg.waitForSelector('text=Klucz wygasł');
ok(await a.pg.locator('#klucz').isVisible(), 'klucz wygasł przy usuwaniu: wraca logowanie');
await a.ctx.close(); await c.ctx.close(); await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
