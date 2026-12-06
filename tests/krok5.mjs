// Sprawdza "Jak sprawdzisz" z kroku 5: odhaczanie i cofanie, dwa telefony odhaczają różne pozycje w tej samej chwili.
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
  { id: 'p3', nazwa: 'żółty ser', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' } ] });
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
const klik = async (pg, nazwa) => { await wiersz(pg, nazwa).locator('input[type=checkbox]').click(); await pg.waitForFunction(() => !document.querySelector('#pozycje input:disabled')); };
const kupioneNaEkranie = (pg, nazwa) => wiersz(pg, nazwa).locator('input[type=checkbox]').isChecked();

start();
const a = await telefon('jan'); const c = await telefon('ania');
// 1. Odhaczenie i cofnięcie
ok(await wiersz(a.pg, 'mleko').locator('input[type=checkbox]').count() === 1, 'przy pozycji jest pole do odhaczenia');
await klik(a.pg, 'mleko');
ok(stan('p1').kupione === true, 'odhaczenie zapisane w pliku na GitHub');
ok(await kupioneNaEkranie(a.pg, 'mleko'), 'na ekranie pozycja odhaczona');
ok(stan('p2').kupione === false && stan('p3').kupione === false, 'pozostałe pozycje nietknięte');
ok(stan('p1').nazwa === 'mleko 2%' && stan('p1').id === 'p1' && stan('p1').autor === 'lagrup7-max', 'nazwa, id i autor bez zmian');
ok(gh.zapisy.length === 1 && gh.zapisy[0].includes('mleko'), 'jeden zapis, opis z nazwą: ' + gh.zapisy[0]);
await klik(a.pg, 'mleko');
ok(stan('p1').kupione === false, 'cofnięcie: znowu niekupione w pliku');
ok(!(await kupioneNaEkranie(a.pg, 'mleko')), 'cofnięcie widać na ekranie');
// 2. Dwa telefony w tej samej chwili, różne pozycje
const o0 = gh.odrzucone;
gh.przedZapisem = () => { const f = plik(); f.pozycje.find(p => p.id === 'p2').kupione = true; ustaw(f); }; // ania zapisała chleb tuż przed janem
await klik(a.pg, 'żółty ser');
ok(gh.odrzucone === o0 + 1, 'konflikt wystąpił (1 zapis odrzucony)');
ok(stan('p3').kupione === true && stan('p2').kupione === true, 'po ponowieniu obie zmiany w pliku (ser od jana, chleb od ani)');
ok(await kupioneNaEkranie(a.pg, 'chleb'), 'na ekranie jana widać też chleb odhaczony przez ani');
await c.pg.click('#odswiez');
await c.pg.waitForFunction(() => document.querySelectorAll('#pozycje input:checked').length === 2);
ok(await kupioneNaEkranie(c.pg, 'chleb') && await kupioneNaEkranie(c.pg, 'ser'), 'drugi telefon po Odśwież: obie pozycje odhaczone');
// 3. Szybkie klikanie dwóch pozycji na jednym telefonie: obie zapisane
await a.pg.locator('#pozycje li', { hasText: 'chleb' }).locator('input').click();
await a.pg.locator('#pozycje li', { hasText: 'mleko' }).locator('input').click();
await a.pg.waitForFunction(() => !document.querySelector('#pozycje input:disabled'));
await a.pg.waitForTimeout(300);
ok(stan('p2').kupione === false && stan('p1').kupione === true, 'dwa szybkie kliknięcia pod rząd: oba zapisane (chleb cofnięty, mleko odhaczone)');
// 4. Pozycja usunięta przez kogoś innego w międzyczasie: komunikat, bez błędu
{ const f = plik(); f.pozycje = f.pozycje.filter(p => p.id !== 'p2'); ustaw(f); }
await a.pg.locator('#pozycje li', { hasText: 'chleb' }).locator('input').click();
await a.pg.waitForSelector('text=już nie ma');
ok(plik().pozycje.length === 2, 'pozycji nie ma w pliku, nic nie dopisano');
// 5. Brak sieci: komunikat, stan wraca do prawdziwego
await a.pg.click('#odswiez'); await a.pg.waitForTimeout(300);
gh.tryb = 'siec';
await a.pg.locator('#pozycje li', { hasText: 'ser' }).locator('input').click();
await a.pg.waitForSelector('text=Brak połączenia');
ok(await kupioneNaEkranie(a.pg, 'ser') === true, 'brak sieci: pole wraca do stanu z pliku (ser nadal odhaczony)');
// 6. Klucz wygasł
gh.tryb = '401';
await a.pg.locator('#pozycje li', { hasText: 'ser' }).locator('input').click();
await a.pg.waitForSelector('text=Klucz wygasł');
ok(await a.pg.locator('#klucz').isVisible(), 'klucz wygasł przy odhaczaniu: wraca logowanie');
await a.ctx.close(); await c.ctx.close(); await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
