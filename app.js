// Logowanie kluczem (krok 2), odczyt listy (krok 3), dopisywanie z bezpiecznym zapisem (krok 4), odhaczanie i cofanie (krok 5), usuwanie i czyszczenie kupionych (krok 6), odświeżanie, tryb offline (krok 7). Wszystko tekstem (textContent), klucz tylko do api.github.com.
const REPO = 'lagrup7-max/pilotaz-lista-zakupow';
const API = 'https://api.github.com';
const KLUCZ = 'zakupy.klucz';
const LISTA = 'zakupy.lista'; // ostatnia pobrana lista, do podglądu bez sieci
const ODSWIEZANIE_MS = 30000;

const PLIK = '/contents/dane/lista.json';
const ZAPIS_PROBY = 4;

let login = '';
let zapisuje = false;
let offline = false;
let oczekujaca = null; // { nazwa, id }: ten sam id przy ponownym kliknięciu, więc pozycja nie zdubluje się

const $ = id => document.getElementById(id);

function komunikat(tekst, blad) {
  const s = $('status');
  s.textContent = tekst;
  s.className = blad ? 'blad' : '';
  s.hidden = !tekst;
}

function pokaz(zalogowany) {
  $('logowanie').hidden = zalogowany;
  $('zalogowany').hidden = !zalogowany;
}

async function gh(sciezka, klucz, accept) {
  return fetch(API + sciezka, {
    headers: { Authorization: 'Bearer ' + klucz, Accept: accept || 'application/vnd.github+json' },
    cache: 'no-store',
  });
}

// Zwraca { ok, login } albo { ok:false, powod: 'wygasl' | 'brak-dostepu' | 'odczyt' | 'siec' }
async function sprawdz(klucz) {
  try {
    const u = await gh('/user', klucz);
    if (u.status === 401) return { ok: false, powod: 'wygasl' };
    if (!u.ok) return { ok: false, powod: 'siec' };
    const { login } = await u.json();
    const r = await gh('/repos/' + REPO, klucz);
    if (r.status === 401) return { ok: false, powod: 'wygasl' };
    if (r.status === 404 || r.status === 403) return { ok: false, powod: 'brak-dostepu' };
    if (!r.ok) return { ok: false, powod: 'siec' };
    const { permissions } = await r.json();
    if (!permissions || !permissions.push) return { ok: false, powod: 'odczyt' };
    return { ok: true, login };
  } catch (e) {
    return { ok: false, powod: 'siec' };
  }
}

const TEKSTY = {
  wygasl: 'Klucz wygasł albo jest błędny. Poproś o nowy klucz i wklej go poniżej.',
  'brak-dostepu': 'Ten klucz nie ma dostępu do listy. Poproś właściciela listy o poprawny klucz.',
  odczyt: 'Ten klucz jest tylko do odczytu, a lista wymaga zapisu. Poproś o klucz z zapisem.',
  siec: 'Brak połączenia z GitHub. Spróbuj za chwilę.',
};

function infoListy(tekst) {
  const e = $('info-listy');
  e.textContent = tekst;
  e.hidden = !tekst;
}

function pokazDate(d) {
  if (!d || !String(d).includes('T')) return d || '';
  const t = new Date(d);
  return isNaN(t) ? String(d) : t.toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function rysuj(pozycje) {
  const ul = $('pozycje');
  ul.replaceChildren();
  const kupione = pozycje.filter(p => p.kupione).length;
  $('wyczysc').hidden = kupione === 0;
  $('wyczysc').textContent = 'Wyczyść kupione (' + kupione + ')';
  if (!pozycje.length) {
    const li = document.createElement('li');
    li.textContent = 'Lista jest pusta';
    ul.append(li);
    zablokujZapis();
    return;
  }
  for (const p of pozycje) {
    const li = document.createElement('li');
    if (p.kupione) li.className = 'kupione';
    const lab = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!p.kupione;
    cb.addEventListener('change', () => przelacz(p.id, cb));
    const tekst = document.createElement('span');
    tekst.className = 'nazwa';
    tekst.textContent = String(p.nazwa);
    lab.append(cb, tekst);
    li.append(lab);
    const usun = document.createElement('button');
    usun.type = 'button';
    usun.className = 'usun cichy';
    usun.textContent = '✕';
    usun.setAttribute('aria-label', 'Usuń: ' + String(p.nazwa));
    usun.addEventListener('click', () => usunPozycje(p.id, String(p.nazwa), usun));
    li.append(usun);
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = [p.autor, pokazDate(p.data)].filter(Boolean).join(', ');
    li.append(meta);
    ul.append(li);
  }
  zablokujZapis();
}

// Tryb offline: tylko podgląd, wszystkie przyciski zmieniające listę są nieaktywne.
function zablokujZapis() {
  if (!offline) return;
  for (const e of document.querySelectorAll('#nowa, #dodaj, #wyczysc, #pozycje input, #pozycje button')) e.disabled = true;
}

function ustawOffline(v, czas) {
  offline = v;
  const e = $('offline');
  e.hidden = !v;
  if (v) {
    e.textContent = czas ? 'Bez połączenia. Widzisz ostatnią listę z ' + pokazDate(czas) + ', zmiany są wyłączone.' : 'Bez połączenia. Nie ma zapisanej listy do podglądu.';
    zablokujZapis();
  } else {
    for (const id of ['nowa', 'dodaj', 'wyczysc']) $(id).disabled = false;
    for (const x of document.querySelectorAll('#pozycje input, #pozycje button')) x.disabled = false;
  }
}

function zCache() {
  try { const c = JSON.parse(localStorage.getItem(LISTA)); return c && Array.isArray(c.pozycje) ? c : null; } catch (e) { return null; }
}

// Pobiera aktualną listę prosto z GitHub (bez pamięci podręcznej, surowa treść UTF-8).
async function wczytaj(zachowajInfo) {
  const klucz = localStorage.getItem(KLUCZ);
  if (!klucz) return;
  if (zachowajInfo !== true) infoListy('');
  let r;
  try {
    r = await gh('/repos/' + REPO + PLIK, klucz, 'application/vnd.github.raw+json');
  } catch (e) {
    const c = zCache();
    if (!offline) { ustawOffline(true, c && c.czas); if (c && !$('pozycje').children.length) rysuj(c.pozycje); }
    return;
  }
  if (r.status === 401) return wyloguj(TEKSTY.wygasl, true);
  if (!r.ok) return infoListy('Nie udało się odczytać listy (kod ' + r.status + ').');
  try {
    const dane = JSON.parse(await r.text());
    if (!Array.isArray(dane.pozycje)) throw new Error('format');
    if (!login) return polacz(klucz, true); // start bez sieci: najpierw odzyskaj login (podpis autora)
    ustawOffline(false);
    localStorage.setItem(LISTA, JSON.stringify({ pozycje: dane.pozycje, czas: new Date().toISOString() }));
    rysuj(dane.pozycje);
  } catch (e) {
    infoListy('Nie udało się odczytać listy (zły format pliku).');
  }
}

// --- Bezpieczny zapis: pobierz świeży plik, nanieś jedną zmianę, zapisz z jego sha; przy konflikcie (409) ponów. ---
function zBase64(b64) {
  const bin = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

function doBase64(tekst) {
  let bin = '';
  for (const b of new TextEncoder().encode(tekst)) bin += String.fromCharCode(b);
  return btoa(bin);
}

function noweId() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

const pauza = ms => new Promise(r => setTimeout(r, ms));

// zmiana(dane) modyfikuje świeżo pobraną listę. Zwraca { ok, dane } albo { ok:false, powod, kod }.
async function zmienListe(zmiana, opis) {
  const klucz = localStorage.getItem(KLUCZ);
  for (let proba = 1; proba <= ZAPIS_PROBY; proba++) {
    let r;
    try {
      r = await gh('/repos/' + REPO + PLIK, klucz);
    } catch (e) {
      return { ok: false, powod: 'siec' };
    }
    if (r.status === 401) return { ok: false, powod: 'wygasl' };
    if (!r.ok) return { ok: false, powod: 'blad', kod: r.status };
    const plik = await r.json();
    let dane;
    try {
      dane = JSON.parse(zBase64(plik.content));
      if (!Array.isArray(dane.pozycje)) throw new Error('format');
    } catch (e) {
      return { ok: false, powod: 'format' };
    }
    zmiana(dane);
    try {
      r = await fetch(API + '/repos/' + REPO + PLIK, {
        method: 'PUT',
        headers: { Authorization: 'Bearer ' + klucz, Accept: 'application/vnd.github+json' },
        body: JSON.stringify({ message: opis, content: doBase64(JSON.stringify(dane, null, 2) + '\n'), sha: plik.sha }),
        cache: 'no-store',
      });
    } catch (e) {
      return { ok: false, powod: 'siec' };
    }
    if (r.ok) return { ok: true, dane };
    if (r.status === 401) return { ok: false, powod: 'wygasl' };
    if (r.status !== 409) return { ok: false, powod: 'blad', kod: r.status };
    await pauza(200 * proba + Math.random() * 300); // ktoś zapisał w tej samej chwili: od nowa ze świeżym plikiem
  }
  return { ok: false, powod: 'konflikt' };
}

const TEKSTY_ZAPISU = {
  siec: 'Brak połączenia z GitHub. Nie zapisano, spróbuj ponownie.',
  konflikt: 'Nie udało się zapisać, bo ktoś zmieniał listę w tej samej chwili. Spróbuj ponownie.',
  format: 'Nie udało się zapisać: plik listy ma zły format.',
};

async function dodaj() {
  if (zapisuje) return;
  const nazwa = $('nowa').value.trim().slice(0, 100);
  if (!nazwa) return;
  zapisuje = true;
  $('dodaj').disabled = true;
  infoListy('Zapisuję...');
  if (!oczekujaca || oczekujaca.nazwa !== nazwa) oczekujaca = { nazwa, id: noweId() };
  const { id } = oczekujaca;
  const autor = login || '?';
  const w = await zmienListe(d => {
    if (!d.pozycje.some(p => p.id === id)) {
      d.pozycje.push({ id, nazwa, kupione: false, autor, data: new Date().toISOString() });
    }
  }, 'Dodano: ' + nazwa + ' (' + autor + ')');
  zapisuje = false;
  $('dodaj').disabled = false;
  if (w.ok) {
    oczekujaca = null;
    $('nowa').value = '';
    infoListy('');
    rysuj(w.dane.pozycje);
    return;
  }
  if (w.powod === 'wygasl') return wyloguj(TEKSTY.wygasl, true);
  infoListy(TEKSTY_ZAPISU[w.powod] || 'Nie udało się zapisać (kod ' + w.kod + ').');
}

// Odhaczanie i cofanie: zapisy jednego telefonu idą po kolei (kolejka), każdy ze świeżym plikiem.
let kolejka = Promise.resolve();
let wKolejce = 0;
function dodajDoKolejki(fn) {
  wKolejce++;
  kolejka = kolejka.then(fn).catch(() => {}).then(() => { wKolejce--; });
}

function przelacz(id, cb) {
  const chce = cb.checked; // stan, który użytkownik właśnie wybrał
  cb.disabled = true;
  dodajDoKolejki(() => zapiszKupione(id, chce, cb));
}

async function zapiszKupione(id, chce, cb) {
  const nazwa = cb.parentElement.textContent;
  let brak = false;
  const w = await zmienListe(d => {
    const p = d.pozycje.find(x => x.id === id);
    if (!p) { brak = true; return; }
    p.kupione = chce;
  }, (chce ? 'Kupione: ' : 'Cofnięto: ') + nazwa);
  if (w.ok && !brak) { infoListy(''); rysuj(w.dane.pozycje); return; }
  cb.disabled = false;
  if (w.ok && brak) { infoListy('Tej pozycji już nie ma na liście (ktoś ją usunął). Odświeżam.'); return wczytaj(true); }
  if (w.powod === 'wygasl') return wyloguj(TEKSTY.wygasl, true);
  cb.checked = !chce; // zapis się nie udał: pole wraca do stanu z pliku
  infoListy(TEKSTY_ZAPISU[w.powod] || 'Nie udało się zapisać (kod ' + w.kod + ').');
}

// Usuwanie: pytanie o potwierdzenie, potem zapis po kolei (ta sama kolejka co odhaczanie), zawsze na świeżym pliku.
function usunPozycje(id, nazwa, przycisk) {
  if (!confirm('Usunąć „' + nazwa + '” z listy?')) return;
  przycisk.disabled = true;
  dodajDoKolejki(() => zapiszUsuniecie(d => { d.pozycje = d.pozycje.filter(p => p.id !== id); }, 'Usunięto: ' + nazwa, () => { przycisk.disabled = false; }));
}

function wyczyscKupione() {
  const ile = $('pozycje').querySelectorAll('li.kupione').length;
  if (!ile) return;
  if (!confirm('Usunąć kupione pozycje (' + ile + ') z listy?')) return;
  const b = $('wyczysc');
  b.disabled = true;
  dodajDoKolejki(() => zapiszUsuniecie(d => { d.pozycje = d.pozycje.filter(p => !p.kupione); }, 'Wyczyszczono kupione (' + ile + ')', () => { b.disabled = false; }));
}

async function zapiszUsuniecie(zmiana, opis, odblokuj) {
  const w = await zmienListe(zmiana, opis);
  if (w.ok) { odblokuj(); infoListy(''); rysuj(w.dane.pozycje); return; }
  odblokuj();
  if (w.powod === 'wygasl') return wyloguj(TEKSTY.wygasl, true);
  infoListy(TEKSTY_ZAPISU[w.powod] || 'Nie udało się zapisać (kod ' + w.kod + ').');
}

function wyloguj(tekst, blad) {
  login = '';
  localStorage.removeItem(KLUCZ);
  localStorage.removeItem(LISTA);
  ustawOffline(false);
  $('pozycje').replaceChildren();
  infoListy('');
  komunikat(tekst || '', blad);
  pokaz(false);
}

async function polacz(klucz, zapamietaj) {
  komunikat('Łączę...');
  const w = await sprawdz(klucz);
  if (w.ok) {
    localStorage.setItem(KLUCZ, klucz);
    login = w.login;
    komunikat('Połączono jako ' + w.login);
    pokaz(true);
    wczytaj();
    return;
  }
  if (w.powod === 'siec') {
    // Brak sieci to nie wygaśnięcie: zapamiętany klucz zostaje.
    if (zapamietaj) {
      // start bez sieci: pokaż ostatnią listę (tylko podgląd)
      const c = zCache();
      komunikat('');
      pokaz(true);
      ustawOffline(true, c && c.czas);
      if (c) rysuj(c.pozycje);
      return;
    }
    komunikat(TEKSTY.siec, true);
    pokaz(false);
    return;
  }
  localStorage.removeItem(KLUCZ);
  komunikat(TEKSTY[w.powod], true);
  pokaz(false);
}

$('zaloguj').addEventListener('click', () => {
  const k = $('klucz').value.trim();
  if (!k) return komunikat('Wklej klucz w pole.', true);
  $('klucz').value = '';
  polacz(k, false);
});

$('wyloguj').addEventListener('click', () => wyloguj());
$('odswiez').addEventListener('click', () => wczytaj());
$('dodaj').addEventListener('click', dodaj);
$('wyczysc').addEventListener('click', wyczyscKupione);
$('nowa').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); dodaj(); } });

// Odświeżanie: co 30 s, po powrocie do aplikacji i gdy wraca sieć. Nie w tle i nie w trakcie zapisu.
function odswiezSamo() {
  if (document.visibilityState === 'hidden' || $('zalogowany').hidden || zapisuje || wKolejce > 0) return;
  wczytaj(true);
}
setInterval(odswiezSamo, ODSWIEZANIE_MS);
document.addEventListener('visibilitychange', odswiezSamo);
window.addEventListener('online', odswiezSamo);
window.addEventListener('pageshow', odswiezSamo);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

const zapamietany = localStorage.getItem(KLUCZ);
if (zapamietany) polacz(zapamietany, true);
else pokaz(false);
