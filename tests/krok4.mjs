// Sprawdza "Jak sprawdzisz" z kroku 4: dopisywanie z podpisem i datą, bezpieczny zapis (świeży plik, jedna zmiana, ponów przy konflikcie).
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

// Stan "GitHub": tekst pliku (UTF-8) i jego sha
const gh = { tekst: '', sha: '', zapisy: [], odrzucone: 0, tryb: 'ok', przedZapisem: null };
function ustaw(obj) { gh.tekst = JSON.stringify(obj, null, 2) + '\n'; gh.sha = crypto.createHash('sha1').update(gh.tekst).digest('hex'); }
const plik = () => JSON.parse(gh.tekst);
const start = () => ustaw({ wersja: 1, pozycje: [
  { id: 'p1', nazwa: 'mleko 2%', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' },
  { id: 'p2', nazwa: 'chleb żytni', kupione: false, autor: 'lagrup7-max', data: '2026-12-06' } ] });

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
        if (gh.przedZapisem) { const f = gh.przedZapisem; gh.przedZapisem = null; f(); } // ktoś inny zapisał w międzyczasie
        const body = JSON.parse(req.postData());
        if (gh.tryb === 'zawsze409' || body.sha !== gh.sha) { gh.odrzucone++; return json(409, { message: 'dane/lista.json does not match ' + body.sha }); }
        gh.tekst = Buffer.from(body.content, 'base64').toString('utf8');
        gh.sha = crypto.createHash('sha1').update(gh.tekst).digest('hex');
        gh.zapisy.push(body.message);
        if (gh.tryb === 'zgubiona') { gh.tryb = 'ok'; return route.abort('failed'); } // zapis przyjęty, odpowiedź zgubiona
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
const nazwy = () => plik().pozycje.map(p => p.nazwa);
const pozycjeNaEkranie = pg => pg.locator('#pozycje li').allInnerTexts();

// 1. Dopisanie "żółty ser" z podpisem i datą
start();
{
  const { ctx, pg } = await telefon('jan');
  ok(await pg.locator('#nowa').isVisible() && await pg.locator('#dodaj').isVisible(), 'jest pole "nowa pozycja" i przycisk "Dodaj"');
  ok(/wersja \d+/.test(await pg.locator('footer').innerText()), 'stopka ma numer wersji');
  await pg.fill('#nowa', '  żółty ser  '); await pg.click('#dodaj');
  await pg.waitForSelector('#pozycje li:has-text("żółty ser")');
  const nowa = plik().pozycje.find(p => p.nazwa === 'żółty ser');
  ok(!!nowa, 'w pliku na GitHub jest "żółty ser" (polskie znaki, bez spacji z brzegów)');
  ok(nowa && nowa.autor === 'jan', 'podpis autora: jan');
  ok(nowa && !isNaN(Date.parse(nowa.data)) && nowa.data.startsWith(new Date().toISOString().slice(0, 4)), 'data dopisania zapisana: ' + (nowa && nowa.data));
  ok(nowa && nowa.kupione === false && typeof nowa.id === 'string' && nowa.id.length >= 8, 'nowa pozycja: niekupiona, stały identyfikator');
  ok(nazwy().join('|') === 'mleko 2%|chleb żytni|żółty ser', 'stare pozycje nietknięte, nowa na końcu');
  ok(plik().pozycje[0].id === 'p1' && plik().pozycje[1].id === 'p2', 'identyfikatory starych pozycji bez zmian');
  ok(gh.zapisy.length === 1 && gh.zapisy[0].includes('żółty ser'), 'jeden zapis, opis zmiany z nazwą: ' + gh.zapisy[0]);
  ok((await pozycjeNaEkranie(pg)).some(t => t.includes('żółty ser') && t.includes('jan')), 'na ekranie "żółty ser" z loginem jan');
  ok(await pg.inputValue('#nowa') === '', 'po zapisie pole jest puste');
  // Enter też dodaje
  await pg.fill('#nowa', 'masło'); await pg.press('#nowa', 'Enter');
  await pg.waitForSelector('#pozycje li:has-text("masło")');
  ok(nazwy().includes('masło'), 'Enter w polu też dopisuje');
  // Puste nic nie zapisuje
  const ile = gh.zapisy.length; await pg.fill('#nowa', '   '); await pg.click('#dodaj'); await pg.waitForTimeout(300);
  ok(gh.zapisy.length === ile, 'pusta nazwa: brak zapisu');
  // Podwójne kliknięcie: jedna pozycja
  await pg.fill('#nowa', 'jajka'); await pg.dblclick('#dodaj');
  await pg.waitForSelector('#pozycje li:has-text("jajka")'); await pg.waitForTimeout(500);
  ok(nazwy().filter(n => n === 'jajka').length === 1, 'podwójne kliknięcie: "jajka" tylko raz');
  // Znaczniki jako tekst
  await pg.fill('#nowa', '<img src=x onerror="window.__xss=1">'); await pg.click('#dodaj');
  await pg.waitForSelector('#pozycje li:has-text("<img")');
  ok(await pg.evaluate(() => window.__xss) === undefined && await pg.locator('#pozycje img').count() === 0, 'nazwa ze znacznikiem zapisana i pokazana jako tekst');
  // 2. Drugi telefon widzi zmianę po "Odśwież"
  const t2 = await telefon('ania');
  ok((await pozycjeNaEkranie(t2.pg)).some(t => t.includes('żółty ser') && t.includes('jan')), 'drugi telefon: widzi "żółty ser" od jan');
  // 3. Konflikt: ania zapisuje w chwili, gdy jan dopisuje -> jan ponawia, obie zmiany zostają
  gh.przedZapisem = () => { const f = plik(); f.pozycje.push({ id: 'zAni01234', nazwa: 'pomidory', kupione: false, autor: 'ania', data: new Date().toISOString() }); ustaw(f); };
  const odrzPrzed = gh.odrzucone;
  await pg.fill('#nowa', 'cebula'); await pg.click('#dodaj');
  await pg.waitForSelector('#pozycje li:has-text("cebula")');
  ok(gh.odrzucone === odrzPrzed + 1, 'konflikt wystąpił (1 zapis odrzucony)');
  ok(nazwy().includes('pomidory') && nazwy().includes('cebula'), 'po ponowieniu obie zmiany są w pliku (pomidory od ani, cebula od jana)');
  ok((await pozycjeNaEkranie(pg)).some(t => t.includes('pomidory')), 'na ekranie jana widać też pozycję ani');
  ok(new Set(plik().pozycje.map(p => p.id)).size === plik().pozycje.length, 'wszystkie identyfikatory różne');
  // 4. Uparty konflikt: po kilku próbach komunikat, tekst zostaje w polu
  gh.tryb = 'zawsze409'; const o2 = gh.odrzucone;
  await pg.fill('#nowa', 'kawa'); await pg.click('#dodaj');
  await pg.waitForSelector('text=Nie udało się zapisać');
  ok(gh.odrzucone - o2 >= 2 && gh.odrzucone - o2 <= 5, 'ponawia kilka razy (' + (gh.odrzucone - o2) + '), nie w nieskończoność');
  ok(await pg.inputValue('#nowa') === 'kawa' && !nazwy().includes('kawa'), 'nieudany zapis: "kawa" zostaje w polu, nie ma jej w pliku');
  // 5. Brak sieci przy zapisie
  gh.tryb = 'siec'; await pg.click('#dodaj'); await pg.waitForSelector('text=Brak połączenia');
  ok(await pg.inputValue('#nowa') === 'kawa', 'brak sieci: tekst zostaje w polu');
  // 5b. Zapis przyjęty, ale odpowiedź zgubiona: ponowne kliknięcie nie dubluje pozycji
  gh.tryb = 'zgubiona'; await pg.click('#dodaj'); await pg.waitForSelector('text=Brak połączenia');
  ok(nazwy().filter(n => n === 'kawa').length === 1, 'zgubiona odpowiedź: "kawa" zapisana raz');
  await pg.click('#dodaj'); await pg.waitForFunction(() => document.getElementById('nowa').value === '');
  ok(nazwy().filter(n => n === 'kawa').length === 1, 'ponowne kliknięcie po zgubionej odpowiedzi: "kawa" nadal tylko raz');
  // 6. Klucz wygasł przy zapisie
  await pg.fill('#nowa', 'herbata');
  gh.tryb = '401'; await pg.click('#dodaj'); await pg.waitForSelector('text=Klucz wygasł');
  ok(await pg.locator('#klucz').isVisible(), 'klucz wygasł przy zapisie: wraca logowanie');
  gh.tryb = 'ok';
  await t2.ctx.close(); await ctx.close();
}
await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
