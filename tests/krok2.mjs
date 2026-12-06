// Sprawdza "Jak sprawdzisz" z kroku 2: logowanie kluczem (z podstawionym GitHubem, bez prawdziwego klucza).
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

// tokens: dobry -> jan, drugi -> ania, wygasly -> 401, bez-repo -> 404, readonly -> push false, xss -> login ze znacznikiem
const users = { 'ghp_dobry': 'jan', 'ghp_ania': 'ania', 'ghp_xss': '<img src=x onerror="window.__xss=1">' };
async function nowaStrona() {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 } });
  const pg = await ctx.newPage(); const calls = []; const hosts = new Set();
  pg.on('request', r => { const u = new URL(r.url()); if (u.hostname !== 'localhost') hosts.add(u.hostname); });
  await pg.route('https://api.github.com/**', route => {
    const req = route.request(); const u = new URL(req.url());
    const t = (req.headers()['authorization'] || '').replace(/^Bearer /, '');
    calls.push({ path: u.pathname, auth: req.headers()['authorization'] });
    const json = (s, o) => route.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    if (t === 'ghp_wygasl') return json(401, { message: 'Bad credentials' });
    if (t === 'ghp_siec') return route.abort('failed');
    if (u.pathname === '/user') return users[t] ? json(200, { login: users[t] }) : json(t === 'ghp_bezrepo' || t === 'ghp_readonly' ? 200 : 401, t === 'ghp_bezrepo' ? { login: 'obcy' } : t === 'ghp_readonly' ? { login: 'czytelnik' } : { message: 'Bad credentials' });
    if (u.pathname === REPO) {
      if (t === 'ghp_bezrepo') return json(404, { message: 'Not Found' });
      if (t === 'ghp_readonly') return json(200, { permissions: { push: false, pull: true } });
      return json(200, { permissions: { push: true, pull: true } });
    }
    return json(404, {});
  });
  return { ctx, pg, calls, hosts };
}
const txt = pg => pg.locator('body').innerText();
async function zaloguj(pg, klucz) { await pg.fill('#klucz', klucz); await pg.click('#zaloguj'); }

// 1. Bez klucza: pole i instrukcja
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base);
  ok(await pg.locator('#klucz').isVisible(), 'bez klucza: widać pole na klucz');
  ok(await pg.locator('#klucz').getAttribute('type') === 'password', 'pole na klucz jest zamaskowane');
  ok(!/Połączono/.test(await txt(pg)), 'bez klucza: brak napisu "Połączono"');
  ok(/ikon/i.test(await txt(pg)) && /klucz/i.test(await txt(pg)), 'jest instrukcja dołączania (ikona, potem klucz)');
  ok(await pg.locator('script:not([src])').count() === 0, 'brak skryptów w treści strony (tylko plik z tego samego adresu)');
  const csp = await pg.getAttribute('meta[http-equiv="Content-Security-Policy"]', 'content');
  ok(!!csp && /script-src 'self'/.test(csp) && /connect-src https:\/\/api\.github\.com/.test(csp), 'polityka CSP: skrypty tylko własne, połączenia tylko z api.github.com');
  await ctx.close();
}
// 2. Dobry klucz: "Połączono jako jan", zapamiętanie po zamknięciu, wylogowanie
{
  const { ctx, pg, calls, hosts } = await nowaStrona(); await pg.goto(base);
  await zaloguj(pg, 'ghp_dobry');
  await pg.waitForSelector('text=Połączono jako jan');
  ok(true, 'dobry klucz: "Połączono jako jan"');
  ok(calls.every(c => c.auth === 'Bearer ghp_dobry'), 'klucz wysyłany w nagłówku Authorization');
  ok([...hosts].every(h => h === 'api.github.com'), 'klucz tylko do api.github.com (hosty: ' + [...hosts].join(',') + ')');
  ok(!(await pg.locator('#klucz').isVisible()), 'po zalogowaniu pole na klucz znika');
  const page2 = await ctx.newPage(); await page2.route('https://api.github.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: r.request().url().endsWith('/user') ? '{"login":"jan"}' : '{"permissions":{"push":true}}' }));
  await page2.goto(base); await page2.waitForSelector('text=Połączono jako jan');
  ok(!(await page2.locator('#klucz').isVisible()), 'po ponownym otwarciu strony nie pyta o klucz');
  await page2.close();
  await pg.reload(); await pg.waitForSelector('text=Połączono jako jan');
  await pg.click('#wyloguj');
  ok(await pg.locator('#klucz').isVisible(), 'Wyloguj: wraca pole na klucz');
  ok(await pg.evaluate(() => Object.keys(localStorage).length) === 0, 'Wyloguj: klucz usunięty z pamięci telefonu');
  await pg.reload(); ok(await pg.locator('#klucz').isVisible(), 'po wylogowaniu i odświeżeniu nadal prosi o klucz');
  await ctx.close();
}
// 3. Druga osoba ze swoim kluczem (osobny telefon = osobny kontekst)
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base); await zaloguj(pg, 'ghp_ania');
  await pg.waitForSelector('text=Połączono jako ania'); ok(true, 'drugi klucz: "Połączono jako ania"'); await ctx.close();
}
// 4. Klucz wygasł (przy logowaniu i po zapamiętaniu)
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base); await zaloguj(pg, 'ghp_wygasl');
  await pg.waitForSelector('text=Klucz wygasł'); ok(true, 'zły/wygasły klucz: komunikat "Klucz wygasł"');
  ok(await pg.locator('#klucz').isVisible(), 'po wygaśnięciu znów można wkleić nowy klucz');
  ok(await pg.evaluate(() => Object.keys(localStorage).length) === 0, 'wygasły klucz nie zostaje w pamięci');
  await ctx.close();
}
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base);
  await pg.evaluate(() => localStorage.setItem('zakupy.klucz', 'ghp_wygasl')); await pg.reload();
  await pg.waitForSelector('text=Klucz wygasł'); ok(true, 'zapamiętany klucz, który wygasł: komunikat "Klucz wygasł"'); await ctx.close();
}
// 5. Klucz bez dostępu do listy, tylko do odczytu, brak sieci, xss
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base); await zaloguj(pg, 'ghp_bezrepo');
  await pg.waitForSelector('text=nie ma dostępu'); ok(true, 'klucz bez dostępu do repo: osobny komunikat'); await ctx.close();
}
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base); await zaloguj(pg, 'ghp_readonly');
  await pg.waitForSelector('text=tylko do odczytu'); ok(true, 'klucz tylko do odczytu: osobny komunikat'); await ctx.close();
}
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base);
  await pg.evaluate(() => localStorage.setItem('zakupy.klucz', 'ghp_siec')); await pg.reload();
  await pg.waitForSelector('text=Bez połączenia');
  ok(await pg.evaluate(() => localStorage.getItem('zakupy.klucz')) === 'ghp_siec', 'brak sieci: klucz zostaje (to nie wygaśnięcie)'); await ctx.close();
}
{
  const { ctx, pg } = await nowaStrona(); await pg.goto(base); await zaloguj(pg, 'ghp_xss');
  await pg.waitForSelector('#status'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => window.__xss) === undefined, 'login ze znacznikiem HTML nie uruchamia kodu');
  ok(await pg.locator('#status img').count() === 0 && (await txt(pg)).includes('<img'), 'login pokazany jako zwykły tekst'); await ctx.close();
}
await b.close(); srv.close();
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
