// Pilnuje, żeby telefon nie mieszał nowego index.html ze starym app.js z pamięci podręcznej:
// każdy lokalny skrypt w index.html ma w adresie ?v=<numer>, taki sam jak numer wersji w stopce.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const fails = []; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const stopka = /<footer>\s*wersja (\d+(?:\.\d+)*)/.exec(html);
ok(!!stopka, 'stopka ma numer wersji' + (stopka ? ' (' + stopka[1] + ')' : ''));
const skrypty = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]);
ok(skrypty.length > 0, 'index.html ładuje skrypt (' + skrypty.join(', ') + ')');
for (const s of skrypty) {
  const m = /^app\.js\?v=(\d+(?:\.\d+)*)$/.exec(s);
  ok(!!m, 'adres skryptu ma numer wersji: ' + s);
  ok(!!m && !!stopka && m[1] === stopka[1], 'numer w adresie skryptu zgodny ze stopką');
  ok(fs.existsSync(path.join(root, s.split('?')[0])), 'plik skryptu istnieje');
}
if (fails.length) { console.log('\nNie przeszło: ' + fails.length); process.exit(1); } console.log('\nWszystko OK');
