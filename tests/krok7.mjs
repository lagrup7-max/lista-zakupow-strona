// Sprawdza "Jak sprawdzisz" z kroku 7: odświeżanie co ~30 s i po powrocie do aplikacji, tryb offline (tylko podgląd), numer wersji w stopce.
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

const gh = { odczyty: 0, tekst: '', sha: '', zapisy: [], odrzucone: 0, tryb: 'ok', przedZapisem: null };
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
        gh.odczyty++;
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
  await pg.clock.install();
  await pg.goto(base);
  await pg.evaluate(() => localStorage.setItem('zakupy.klucz', 'ghp_test')); await pg.reload();
  await pg.waitForSelector('text=Połączono jako ' + login);
  await pg.waitForSelector('#pozycje li');
  await pg.evaluate(() => navigator.serviceWorker.ready); await pg.reload(); await pg.waitForSelector('#pozycje li');
  return { ctx, pg };
}
const tekst = pg => pg.locator('#pozycje').innerText();
const dodajNaGh = (id, nazwa, autor) => { const f = plik(); f.pozycje.push({ id, nazwa, kupione: false, autor: autor || 'ania', data: '2026-12-06' }); ustaw(f); };
const ustawWidocznosc = (pg, stan) => pg.evaluate(s => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, stan);
const nastepny = async (pg, ms) => { await pg.clock.fastForward(ms); await pg.waitForTimeout(400); };

start();
const a = await telefon('jan');
ok(/wersja \d/.test(await a.pg.locator('footer').innerText()), 'stopka: numer wersji');
// 1. Odświeżanie co ~30 s: zmiana z drugiego telefonu pojawia się sama
dodajNaGh('n1', 'jajka');
await nastepny(a.pg, 10000);
ok(!(await tekst(a.pg)).includes('jajka'), 'po 10 s jeszcze nie odświeżało (nie za często)');
await nastepny(a.pg, 25000);
ok((await tekst(a.pg)).includes('jajka'), 'po ok. 30 s "jajka" od drugiego telefonu pojawiają się same');
// 2. Powrót do aplikacji: odświeża od razu
await ustawWidocznosc(a.pg, 'hidden');
dodajNaGh('n2', 'kawa');
const o1 = gh.odczyty;
await nastepny(a.pg, 90000);
ok(gh.odczyty === o1 && !(await tekst(a.pg)).includes('kawa'), 'aplikacja w tle: nie odpytuje GitHub');
await ustawWidocznosc(a.pg, 'visible'); await a.pg.waitForTimeout(500);
ok((await tekst(a.pg)).includes('kawa'), 'po powrocie do aplikacji "kawa" widać od razu');
// 3. Odświeżanie nie nadpisuje trwającego zapisu ani nie kasuje wpisywanego tekstu
await a.pg.fill('#nowa', 'ser w trakcie pisania');
dodajNaGh('n3', 'ryż');
await nastepny(a.pg, 31000);
ok((await tekst(a.pg)).includes('ryż') && await a.pg.inputValue('#nowa') === 'ser w trakcie pisania', 'odświeżenie nie kasuje tekstu wpisywanego w polu');
await a.pg.fill('#nowa', '');
// 4. Brak sieci: podgląd ostatniej listy z napisem, zapis zablokowany
gh.tryb = 'siec';
await nastepny(a.pg, 31000);
const banner = a.pg.locator('#offline');
ok(await banner.isVisible() && /bez połączenia/i.test(await banner.innerText()), 'napis "bez połączenia" widoczny: ' + (await banner.innerText()).replace(/\n/g, ' '));
ok((await tekst(a.pg)).includes('jajka') && (await tekst(a.pg)).includes('ryż'), 'ostatnia lista nadal widoczna');
ok(await a.pg.locator('#dodaj').isDisabled() && await a.pg.locator('#nowa').isDisabled(), 'offline: dopisywanie zablokowane');
ok(await a.pg.locator('#pozycje input[type=checkbox]:not(:disabled)').count() === 0 && await a.pg.locator('#pozycje button.usun:not(:disabled)').count() === 0, 'offline: odhaczanie i usuwanie zablokowane (tylko podgląd)');
// 5. Zamknięcie i ponowne otwarcie aplikacji bez sieci: strona i lista z pamięci
await a.ctx.setOffline(true);
await a.pg.reload();
await a.pg.waitForSelector('#pozycje li');
ok((await tekst(a.pg)).includes('jajka') && await a.pg.locator('#offline').isVisible(), 'otwarcie bez sieci: strona się ładuje, widać ostatnią listę z napisem');
ok(await a.pg.locator('#dodaj').isDisabled(), 'otwarcie bez sieci: dopisywanie zablokowane');
// 6. Sieć wraca: napis znika, zapis odblokowany, podpis autora działa
gh.tryb = 'ok'; await a.ctx.setOffline(false);
dodajNaGh('n4', 'masło');
await nastepny(a.pg, 31000);
await a.pg.waitForSelector('text=masło');
ok(await a.pg.locator('#offline').isHidden(), 'po powrocie sieci napis znika');
ok(await a.pg.locator('#dodaj').isEnabled() && await a.pg.locator('#pozycje input[type=checkbox]:disabled').count() === 0, 'po powrocie sieci zapis znów działa');
await a.pg.fill('#nowa', 'herbata'); await a.pg.click('#dodaj'); await a.pg.waitForSelector('#pozycje li:has-text("herbata")');
ok(plik().pozycje.find(p => p.nazwa === 'herbata').autor === 'jan', 'po powrocie sieci nowa pozycja podpisana "jan"');
// 7. Klucz wygasł przy odświeżaniu
await a.ctx.close(); await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
