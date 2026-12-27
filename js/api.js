import { ROMAN, UNIVERSE, UNIVERSE_WORD, cleanBook, guessGenres, guessKind, label, norm, parseTitle, titleParts, tomesFromTitles, validIsbn } from './logic.js';
import { SERIES } from './series.js';
import { bookOf, isbn10, isbn13, pickBnf, pickTome, readRecords } from './bnf.js';
import { coverQueries, isBox, sameBook, sharper } from './couv.js';
import { pickSynopsis } from './synopsis.js';

const FIELDS = 'key,title,author_name,author_alternative_name,cover_i,subject,publisher,first_publish_year,edition_count,number_of_pages_median,series_key,series_name,series_position,editions,editions.title,editions.cover_i,editions.isbn,editions.language,editions.publisher';
const SUBJECTS = {
  Fantasy: 'fantasy', 'Science-fiction': 'science fiction', Policier: 'detective and mystery stories', Horreur: 'horror',
  Aventure: 'adventure', Historique: 'historical fiction', Romance: 'romance', Humour: 'humor',
  'Super-héros': 'superheroes', Contemporain: 'fiction', Classique: 'classic literature', Essai: 'essays',
};
const KIND_SUBJECT = { manga: 'manga', bd: 'comics', comic: 'comics' };

async function getJson(url, options = {}, wait = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), wait);
  try {
    const res = await fetch(url, { ...options, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

const words = (names) => new Set(names.flatMap((n) => norm(n).split(' ')).filter((w) => w.length > 2));
/** Vrai si un auteur est commun, quel que soit l'ordre ou l'écriture du nom. */
function sameAuthor(doc, authors) {
  const mine = words(authors);
  return !mine.size || [...words([...(doc.author_name || []), ...(doc.author_alternative_name || [])])].some((w) => mine.has(w));
}

/** Une série de la liste intégrée, d'après son nom ou celui d'un de ses tomes : { series, volume, entry }, ou null. */
export function listed(b, title = b.title) {
  const text = String(title ?? '').trim();
  const numbered = text.match(/^(.+?)[\s,-]+(\d{1,3}|[IVX]+)$/);
  const parts = titleParts(text).map(norm); const [head] = parts; const end = parts.at(-1);
  if (!head || parts.length > 2) return null;
  for (const entry of SERIES) {
    const names = entry.names.map(norm); const { series } = entry;
    // Sans auteur, seul un nom de série assez long suffit.
    if (b.authors?.length ? !sameAuthor({ author_name: entry.authors }, b.authors) : !names.some((n) => n.length > 7 && head.startsWith(n))) continue;
    const i = entry.titles.findIndex((ts) => ts.some((t) => norm(t) === end));
    if (parts.length === 1 && names.includes(head)) {
      // « Naruto » tout court : le tome 1 par défaut, mais un catalogue peut nommer ainsi n'importe quel tome.
      if (!entry.whole) return { series, volume: 1, entry, bare: true, sure: !!entry.titles[0]?.some((t) => names.includes(norm(t))) };
      continue;
    }
    if (i >= 0 && (parts.length === 1 || names.includes(head))) return { series, volume: i + 1, entry };
    if (numbered && names.includes(norm(titleParts(numbered[1]).join(' ')))) return { series, volume: ROMAN[numbered[2]] || Number(numbered[2]) || 1, entry };
  }
  return null;
}
const entryOf = (b) => {
  const name = norm(titleParts(b.series).join(' '));
  return SERIES.find((e) => e.names.some((n) => norm(n) === name) && (!b.authors?.length || sameAuthor({ author_name: e.authors }, b.authors)));
};
/** Ce que la liste intégrée sait d'une série : ses autres noms, et `over` si elle est terminée (seules celles sans titres de tomes le disent). */
export function about(b) {
  const e = entryOf(b); return { names: e?.names || [], over: !!e?.titles.length && e.titles.every((t) => !t.length) };
}
/** Les tomes connus sans réseau, ou null. */
export function builtin(b) {
  const e = entryOf(b);
  return e?.titles.length ? { ref: '', closed: true, tomes: e.titles.map(([title = ''], i) => ({ volume: i + 1, title, cover: '', pages: null, isbn: '' })) } : null;
}

function draft(raw) {
  const { series, volume, title } = parseTitle(raw.title);
  const { id, ...book } = cleanBook({ ...raw, title, series, volume });
  const hit = volume == null && listed(book);
  return hit ? { ...book, series: hit.series, volume: hit.volume, byRef: true } : book;
}

const LATIN = /^[\p{Script=Latin}\p{M}\s.'’,-]+$/u;
/** « 尾田栄一郎 » → « Eiichiro Oda » : le catalogue garde les autres écritures à part. */
const romanized = new Map();
function authorNames(doc) {
  const names = (doc.author_name || []).slice(0, 3);
  if (names.length !== 1 || LATIN.test(names[0])) return names;
  // Plusieurs transcriptions circulent (« Echiro Oda ») : la plus complète gagne, la même pour tous les tomes.
  const best = (doc.author_alternative_name || []).filter((n) => LATIN.test(n) && /^\p{Lu}\S+ \S+$/u.test(n) && !n.includes(',') && n !== n.toUpperCase())
    .concat(romanized.get(names[0]) || []).sort((a, b) => norm(b).length - norm(a).length || a.localeCompare(b))[0];
  if (best) romanized.set(names[0], best);
  return [best || names[0]];
}

/** Les séries d'Open Library ont un nom anglais ; voici le nom français des plus courantes. */
const SERIES_FR = {
  'the hunger games': 'Hunger Games', 'the lord of the rings': 'Le Seigneur des anneaux', 'the inheritance cycle': 'L’Héritage',
  'the kingkiller chronicle': 'Chronique du tueur de roi', millennium: 'Millénium', 'hyperion cantos': 'Les Cantos d’Hypérion',
  'foundation trilogy': 'Fondation', foundation: 'Fondation', 'the chronicles of narnia': 'Le Monde de Narnia',
  'his dark materials': 'À la croisée des mondes', 'the witcher': 'Le Sorceleur', 'the dark tower': 'La Tour sombre',
  // Les tomes français sont découpés autrement : seules les intégrales suivent la numérotation d'origine.
  'percy jackson the olympians': 'Percy Jackson', discworld: 'Les Annales du Disque-monde', 'the adventures of tintin': 'Tintin',
  'a song of ice and fire': 'Le Trône de fer, intégrale',
};
/** La série d'une œuvre et sa place dedans, sauf pour les coffrets (« 1-3 »). */
function refOf(doc) {
  const i = (doc.series_position || []).findIndex((p) => /^\d{1,3}$/.test(p));
  const name = doc.series_name?.[i]; const key = doc.series_key?.[i];
  return name && key ? { ref: key, series: SERIES_FR[norm(name)] || name, volume: Number(doc.series_position[i]) } : null;
}
function fromOpenLibrary(doc) {
  const ed = doc.editions?.docs?.[0] || {};
  const subjects = doc.subject || [];
  const cover = ed.cover_i || doc.cover_i;
  const b = draft({
    title: ed.title || doc.title, authors: authorNames(doc),
    kind: guessKind(subjects.slice(0, 40), [ed.publisher].flat().join(' '), doc.number_of_pages_median),
    genres: guessGenres(subjects.slice(0, 40)), pages: doc.number_of_pages_median,
    isbn: (ed.isbn || []).find((i) => i.length === 13) || ed.isbn?.[0],
    cover: cover > 0 ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : '',
  });
  // Le numéro écrit sur la couverture française passe avant celui du catalogue.
  const r = refOf(doc);
  if (r && b.volume == null) return { ...b, ...r, byRef: true };
  return r && (b.byRef || norm(r.series) === norm(b.series)) && r.volume === b.volume ? { ...b, ref: r.ref } : b;
}
function fromGoogle({ volumeInfo: v = {} }) {
  const cats = v.categories || [];
  const ids = v.industryIdentifiers || [];
  return draft({
    title: [v.title, /\b(tome|vol|t)\b/i.test(v.subtitle || '') ? v.subtitle : ''].filter(Boolean).join(', '),
    authors: (v.authors || []).slice(0, 3), kind: guessKind(cats, v.publisher, v.pageCount), genres: guessGenres(cats),
    pages: v.pageCount, isbn: (ids.find((i) => i.type === 'ISBN_13') || ids[0])?.identifier,
    cover: (v.imageLinks?.thumbnail || '').replace(/^http:/, 'https:').replace('&edge=curl', ''),
  });
}

async function olDocs(q, extra = {}, wait = 20000) {
  const params = new URLSearchParams({ q, fields: FIELDS, lang: 'fr', limit: '20', ...extra });
  const url = `https://openlibrary.org/search.json?${params}`;
  const data = await getJson(url, {}, wait).catch(() => getJson(url, {}, wait)); // le service a des ratés passagers
  const docs = (data.docs || []).filter((d) => d.title);
  docs.forEach(authorNames); // premier passage : choisit une transcription commune
  return docs;
}
const openLibrary = async (q, extra) => (await olDocs(q, extra)).map(fromOpenLibrary);
// Clé publique par nature : Google ne l'accepte que pour Books et depuis l'adresse de l'appli.
const GOOGLE_KEY = 'AIzaSyCfX4_HX_m1ryQ8c_Owx-aX0zMNu7wv3I8';
async function google(q, extra = {}) {
  const params = new URLSearchParams({ q, maxResults: '20', printType: 'books', country: 'FR', ...extra, ...(GOOGLE_KEY ? { key: GOOGLE_KEY } : {}) });
  // Google vérifie l'adresse complète de la page, que la règle générale du site réduit au domaine.
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, { referrerPolicy: 'no-referrer-when-downgrade' });
  return (data.items || []).map(fromGoogle);
}

/** Interroge les deux catalogues ; n'échoue que si aucun ne répond. */
async function both(a, b) {
  const res = await Promise.allSettled([a, b]);
  if (res.every((r) => r.status === 'rejected')) throw new Error('catalogues');
  const seen = new Map();
  for (const b2 of res.flatMap((r) => r.value || [])) {
    // Une série trouvée au catalogue ne se lit pas dans le titre : on compare alors les titres.
    const k = `${norm((!b2.byRef && b2.series) || b2.title)}#${(!b2.byRef && b2.volume) || ''}|${norm(b2.authors[0])}`;
    const prev = seen.get(k);
    if (!prev) seen.set(k, b2);
    else for (const f of ['cover', 'pages', 'isbn']) prev[f] ||= b2[f];
    if (prev && !prev.series && b2.byRef) Object.assign(prev, { series: b2.series, volume: b2.volume, ref: b2.ref, byRef: true });
  }
  return [...seen.values()];
}

// Les caractères spéciaux de la recherche avancée feraient échouer la requête.
const plain = (q) => q.replace(/[":()[\]{}^~*?\\/+!&|-]/g, ' ').replace(/\s+/g, ' ').trim();

export const search = (q) => both(google(plain(q), { langRestrict: 'fr' }), openLibrary(plain(q)));

// ---------- Livre scanné ----------

const NOBODY = /^(?:anonimo|anonyme|anonymous|collectif|unknown|inconnu|divers)$/i;
const people = (names = []) => names.filter((n) => !NOBODY.test(n) && !/[;()]/.test(n));
/** Le nom d'usage d'une série : « Star Wars Republic Commando » et « Le cycle de Dune » → « Republic Commando », « Dune ». */
export function seriesName(raw, authors = []) {
  const name = String(raw ?? '').trim(); const bare = name.replace(UNIVERSE, '');
  const known = [name, bare, name.replace(UNIVERSE_WORD, '')].map((series) => series && entryOf({ series, authors })).find(Boolean);
  return known ? known.series : bare;
}

/**
 * Le livre d'un ISBN d'après les trois catalogues, ou null. Chacun ne sait qu'une partie : Google nomme souvent tous
 * les tomes comme la série, Open Library mélange les éditions, la BnF ignore les livres tout récents.
 * `google` et `ol` : [{ title, subtitle, authors, pages, kind, genres, cover, exact }] ; `exact` : la notice porte bien cet ISBN.
 * `check` signale ce que l'utilisateur doit vérifier : 'tome' ou 'livre'.
 */
export function mergeIsbn(isbn, { bnf = null, google: g = [], ol = [] }) {
  const sure = [...g, ...ol].filter((o) => o.exact);
  const others = sure.length || bnf ? sure : [...g, ...ol].slice(0, 1);
  if (!bnf && !others.length) return null;
  const goog = others.filter((o) => g.includes(o)); const open = others.filter((o) => ol.includes(o));
  const authors = [goog.map((o) => people(o.authors)), [people(bnf?.authors)], open.map((o) => people(o.authors))].flat().find((l) => l.length) || [];

  // Tous les titres connus, du plus sûr au moins sûr : le tome peut n'être écrit que dans un seul.
  const titles = [bnf?.extra && `${bnf.whole} : ${bnf.extra}`, bnf?.title, bnf?.whole,
    ...others.flatMap((o) => [o.subtitle && `${o.title} : ${o.subtitle}`, o.title, o.subtitle])].filter(Boolean).map((t) => t.replace(/^\[(.+)\]$/, '$1'));
  const parsed = titles.map(parseTitle);
  const hits = [...titles, ...parsed.filter((p) => p.volume != null).map((p) => p.title)].map((t) => listed({ authors }, t)).filter(Boolean);
  const precise = hits.find((x) => !x.bare); const bare = hits.find((x) => x.bare);
  const named = parsed.find((p) => p.volume != null);
  const ref = open.map((o) => o.ref).find(Boolean);

  let series = ''; let volume = null;
  const set = (s, v) => { series = seriesName(s, authors); volume = v; };
  if (bnf?.series && bnf.volume != null) set(bnf.series, bnf.volume);
  else if (precise) set(precise.series, precise.volume);
  else if (named) set(named.series, named.volume);
  else if (bnf?.series) set(bnf.series, null);
  else if (bare) set(bare.series, bare.sure ? bare.volume : null);
  else if (ref) set(ref.series, ref.volume);

  // Le titre propre au tome : ni le nom de la série, ni un texte qui la contient (« Avec le jeu de tarot Berserk exclusif »).
  const key = norm(series);
  const official = [precise, bare?.sure && bare].filter((x) => x && x.volume === volume && norm(x.series) === key).map((x) => x.entry.titles[volume - 1]?.[0]).find(Boolean);
  const own = (t) => t && (!key || (norm(t) !== key && !` ${norm(t)} `.includes(` ${key} `)));
  const clean = (t) => t.replace(/^\[(.+)\]$/, '$1');
  const title = official || (bnf?.title && (own(bnf.title) || !key) ? bnf.title : '')
    || [...parsed.filter((p) => p.volume != null && p.title !== label(p)).map((p) => p.title), ...others.flatMap((o) => (series ? [o.title, o.subtitle] : [o.title]))].filter(Boolean).map(clean).find(own)
    || (series && volume != null ? label({ series, volume }) : series || bnf?.whole || clean(others[0].title));

  const first = (f, list = [...goog, ...open]) => list.map((o) => o[f]).find((v) => (Array.isArray(v) ? v.length : v));
  const kinds = [bnf?.kind, ...others.map((o) => o.kind)].filter(Boolean);
  const book = cleanBook({
    title, series, volume, authors, isbn, genres: first('genres') || [],
    kind: bnf?.kind || kinds.find((k) => k !== 'roman') || 'roman',
    pages: bnf?.pages || first('pages'), cover: first('cover', open) || first('cover', goog),
  });
  // Open Library compte le traducteur parmi les auteurs : une série connue dit qui a écrit le roman.
  const writers = book.kind === 'roman' && series ? entryOf(book)?.authors : null;
  const mine = writers ? book.authors.filter((a) => sameAuthor({ author_name: writers }, [a])) : [];
  if (mine.length) book.authors = mine;
  const { id, ...rest } = book;
  const check = !bnf && !sure.length ? 'livre' : series && volume == null ? 'tome' : '';
  // La couverture de la BnF doit d'abord être essayée : elle n'existe pas pour tous ses livres.
  return { ...rest, ...(check ? { check } : {}), ...(bnf?.cover && !first('cover', open) ? { tryCover: bnf.cover } : {}) };
}

/**
 * La BnF est un service public sans clé : une demande à la fois, espacées, chaque réponse gardée le temps de la visite.
 * Après deux échecs de suite, elle est laissée tranquille cinq minutes et les autres catalogues répondent seuls.
 */
const bnf = { last: Promise.resolve(), fails: 0, until: 0, seen: new Map() };
const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
function bnfXml(query, max, wait) {
  if (bnf.seen.has(query)) return Promise.resolve(bnf.seen.get(query));
  const run = bnf.last.then(async () => {
    if (Date.now() < bnf.until) throw new Error('BnF en pause');
    const params = new URLSearchParams({ version: '1.2', operation: 'searchRetrieve', maximumRecords: String(max), query });
    try {
      const res = await fetch(`https://catalogue.bnf.fr/api/SRU?${params}`, { signal: AbortSignal.timeout(wait) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text(); bnf.fails = 0; bnf.seen.set(query, xml); return xml;
    } catch (e) {
      bnf.fails += 1; if (bnf.fails >= 2) { bnf.fails = 0; bnf.until = Date.now() + 300000; }
      throw e;
    }
  });
  bnf.last = run.catch(() => {}).then(() => pause(600));
  return run;
}
async function googleIsbn(isbn, codes) {
  const params = new URLSearchParams({ q: `isbn:${isbn}`, country: 'FR', key: GOOGLE_KEY });
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, { referrerPolicy: 'no-referrer-when-downgrade' });
  return (data.items || []).map((it) => {
    const v = it.volumeInfo || {};
    return { ...fromGoogle(it), title: v.title || '', subtitle: v.subtitle || '', exact: (v.industryIdentifiers || []).some((x) => codes.includes(x.identifier)) };
  }).filter((o) => o.title);
}
async function olIsbn(isbn, codes) {
  return (await olDocs(`isbn:${isbn}`, { limit: '1' }, 9000)).map((doc) => {
    const ed = doc.editions?.docs?.[0] || {};
    return { ...fromOpenLibrary(doc), title: ed.title || doc.title, subtitle: '', ref: refOf(doc), exact: (ed.isbn || []).some((i) => codes.includes(i)),
      cover: ed.cover_i > 0 ? `https://covers.openlibrary.org/b/id/${ed.cover_i}-M.jpg` : '' };
  });
}
/** Vrai si une image existe à cette adresse. */
const shows = (url) => new Promise((ok) => {
  const img = new Image(); const end = (v) => { clearTimeout(timer); ok(v); }; const timer = setTimeout(() => end(false), 10000);
  img.onload = () => end(img.naturalWidth > 10); img.onerror = () => end(false); img.src = url;
});
async function withCover({ tryCover, ...b }) {
  return tryCover && await shows(tryCover) ? { ...b, cover: tryCover } : b;
}

/** Le livre qui porte cet ISBN, ou null. `patient` attend plus longtemps la BnF, `complete` dit si elle a répondu. */
export async function byIsbn(raw, { patient = false } = {}) {
  const valid = validIsbn(raw); if (!valid) return null;
  const isbn = isbn13(valid); const codes = [isbn, isbn10(isbn)].filter(Boolean);
  const ask = () => bnfXml(`bib.isbn any "${codes.join(' ')}"`, 5, patient ? 25000 : 12000);
  const [b, g, o] = await Promise.allSettled([ask(), googleIsbn(isbn, codes), olIsbn(isbn, codes)]);
  if ([b, g, o].every((r) => r.status === 'rejected')) throw new Error('catalogues');
  const book = mergeIsbn(isbn, { bnf: b.value ? pickBnf(b.value, isbn) : null, google: g.value, ol: o.value });
  return book && { ...await withCover(book), complete: b.status === 'fulfilled' };
}
/** Un tome sans ISBN, retrouvé par sa série et son auteur : { authors, kind, pages, cover }, ou null. */
export async function byTome({ series, volume, authors }) {
  if (!series || volume == null || !authors?.length) return null;
  const xml = await bnfXml(`bib.title all "${plain(series)}" and bib.author all "${plain(authors[0])}"`, 60, 30000);
  const b = pickTome(xml, series, volume);
  // Une autre édition peut avoir un autre nombre de pages.
  return b && withCover({ title: '', series, volume, authors, kind: b.kind, pages: null, cover: '', tryCover: b.cover, isbn: '' });
}

/** Couverture, pages et ISBN d'un livre précis, ou null s'il n'est pas au catalogue. */
export async function details(b) {
  const q = plain(b.series && b.volume != null ? `${b.series} tome ${b.volume}` : `${b.title} ${b.authors[0] || ''}`);
  const same = (o) => (b.volume != null ? o.volume === b.volume && norm(o.series) === norm(b.series) : norm(o.title) === norm(b.title));
  const hit = (await openLibrary(q)).filter(same).find((o) => o.cover);
  return hit ? { cover: hit.cover, pages: hit.pages, isbn: hit.isbn } : null;
}

// ---------- Couvertures des autres éditions ----------

const olCover = (id) => `https://covers.openlibrary.org/b/id/${id}-M.jpg`;
async function googleCovers(q, keep) {
  const params = new URLSearchParams({ q, maxResults: '40', printType: 'books', country: 'FR', key: GOOGLE_KEY });
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, { referrerPolicy: 'no-referrer-when-downgrade' });
  return (data.items || []).map(({ volumeInfo: v = {} }) => ({
    title: [v.title, v.subtitle].filter(Boolean).join(' : '), authors: v.authors || [], french: v.language === 'fr',
    cover: sharper((v.imageLinks?.thumbnail || '').replace(/^http:/, 'https:').replace('&edge=curl', '')),
  })).filter((o) => o.cover && keep(o));
}
/** Les éditions d'une œuvre : toutes les françaises, et quelques autres. */
async function editionCovers(key) {
  const { entries = [] } = await getJson(`https://openlibrary.org${key}/editions.json?limit=500`, {}, 25000);
  const all = entries.filter((e) => e.covers?.[0] > 0 && !isBox(e.title))
    .map((e) => ({ title: e.title || '', cover: olCover(e.covers[0]), french: (e.languages || []).some((l) => l.key === '/languages/fre') }));
  return [...all.filter((o) => o.french), ...all.filter((o) => !o.french).slice(0, 9)];
}
async function openCovers(q, keep) {
  const docs = (await olDocs(q, { limit: '10' })).map((d) => ({ d, ed: d.editions?.docs?.[0] || {} }))
    .filter(({ d, ed }) => [ed.title, d.title].some((title) => title && keep({ title, authors: [...(d.author_name || []), ...(d.author_alternative_name || [])] })));
  const res = await Promise.allSettled(docs.slice(0, 2).map(({ d }) => editionCovers(d.key)));
  return docs.flatMap(({ d, ed }, i) => [
    ...(ed.cover_i > 0 ? [{ title: ed.title || d.title, cover: olCover(ed.cover_i), french: [ed.language].flat().includes('fre') }] : []), ...(res[i]?.value || [])]);
}
async function bnfCovers({ title, author }, keep) {
  const xml = await bnfXml(`bib.title all "${title}"${author ? ` and bib.author all "${author}"` : ''}`, 20, 20000);
  const books = readRecords(xml).map(bookOf).filter((o) => o?.cover)
    .map((o) => ({ title: [o.series, o.whole, o.title, o.extra].filter(Boolean).join(' '), volume: o.volume, authors: o.authors, cover: o.cover, french: true }))
    .filter(keep).slice(0, 8);
  const ok = await Promise.all(books.map((o) => shows(o.cover))); // la BnF n'a pas l'image de toutes ses notices
  return books.filter((_, i) => ok[i]);
}
/**
 * Cherche les couvertures d'un livre, ou celles d'un texte libre `q`. `add([{ title, cover, french }])` est appelée à chaque
 * réponse, sans doublon d'adresse. Renvoie le nombre de demandes restées sans réponse ; échoue si aucune n'a abouti.
 */
export async function findCovers(b, q, add) {
  const seen = new Set();
  const give = (list) => {
    const news = list.filter((o) => !seen.has(o.cover) && seen.add(o.cover)); if (news.length) add(news);
  };
  const jobs = [];
  if (q) {
    const code = validIsbn(q); const text = code ? `isbn:${code}` : plain(q); const any = () => true;
    jobs.push(googleCovers(text, any), openCovers(text, any));
    if (!code) jobs.push(bnfCovers({ title: text }, any));
  } else {
    const keep = (o) => sameBook(b, o) && (!o.authors?.length || sameAuthor({ author_name: o.authors }, b.authors || []));
    if (validIsbn(b.isbn)) jobs.push(googleCovers(`isbn:${b.isbn}`, keep), openCovers(`isbn:${b.isbn}`, keep));
    // Google range souvent les mangas et les BD sous « Dreamland T03 », que « tome 3 » ne trouve pas.
    if (b.series && Number.isInteger(b.volume)) {
      const who = b.authors?.[0]?.split(' ').pop(); const short = `${plain(b.series)} T${String(b.volume).padStart(2, '0')}`;
      jobs.push(googleCovers(`intitle:${short}${who ? ` inauthor:${plain(who)}` : ''}`, keep));
    }
    for (const x of coverQueries(b)) {
      jobs.push(googleCovers(`intitle:${x.title}${x.author ? ` inauthor:${x.author}` : ''}`, keep), openCovers(`${x.title} ${x.author}`.trim(), keep), bnfCovers(x, keep));
    }
  }
  const res = await Promise.allSettled(jobs.map((j) => j.then(give)));
  const failed = res.filter((r) => r.status === 'rejected').length;
  if (failed === res.length) throw new Error('catalogues');
  return failed;
}

// ---------- Résumés ----------

async function googleTexts(q, codes = []) {
  const params = new URLSearchParams({ q, maxResults: '20', printType: 'books', country: 'FR', langRestrict: 'fr', key: GOOGLE_KEY });
  const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`, { referrerPolicy: 'no-referrer-when-downgrade' });
  return (data.items || []).map(({ volumeInfo: v = {} }) => ({
    title: [v.title, v.subtitle].filter(Boolean).join(' : '), authors: v.authors || [], text: v.description || '', source: 'Google Books',
    exact: (v.industryIdentifiers || []).some((x) => codes.includes(x.identifier)),
  }));
}
async function bnfTexts(query, codes = []) {
  return readRecords(await bnfXml(query, 20, 20000)).map(bookOf).filter((o) => o?.summary)
    .map((o) => ({ title: [o.series, o.whole, o.title, o.extra].filter(Boolean).join(' '), volume: o.volume, authors: o.authors, text: o.summary, source: 'BnF', exact: o.isbns.some((i) => codes.includes(i)) }));
}
/**
 * Le résumé français d'un livre : { text, source, volume }, ou null si les catalogues n'en ont pas. Échoue si aucun ne répond.
 * Par ISBN d'abord, puis par titre ; `volume` : 1 quand c'est celui du premier tome.
 */
export async function synopsisOf(b) {
  const isbn = b.isbn && isbn13(b.isbn); const codes = isbn ? [isbn, isbn10(isbn)].filter(Boolean) : [];
  const list = []; let failed = 0; let asked = 0;
  const ask = async (jobs) => {
    const res = await Promise.allSettled(jobs); asked += res.length; failed += res.filter((r) => r.status === 'rejected').length;
    list.push(...res.flatMap((r) => r.value || []).filter((o) => o.exact || !o.authors.length || sameAuthor({ author_name: o.authors }, b.authors || [])));
    const hit = pickSynopsis(b, list); return hit && !hit.volume ? hit : null;
  };
  if (isbn) { const hit = await ask([googleTexts(`isbn:${isbn}`, codes), bnfTexts(`bib.isbn any "${codes.join(' ')}"`, codes)]); if (hit) return hit; }
  for (const { title, author } of coverQueries(b)) {
    const hit = await ask([googleTexts(`intitle:${title}${author ? ` inauthor:${author}` : ''}`), bnfTexts(`bib.title all "${title}"${author ? ` and bib.author all "${author}"` : ''}`)]);
    if (hit) return hit;
  }
  if (b.series && b.volume > 1) {
    const who = plain(surnameOf(b));
    await ask([googleTexts(`intitle:${plain(b.series)} tome 1${who ? ` inauthor:${who}` : ''}`)]);
  }
  const hit = pickSynopsis(b, list);
  // Un catalogue muet : on ne conclut pas que le résumé n'existe pas.
  if (!hit && failed && (failed === asked || failed > asked / 2)) throw new Error('catalogues');
  return hit;
}

// ---------- Séries ----------

const surnameOf = (b) => (b.authors?.[0] || '').split(' ').pop();
/** Les tomes d'une série sans numéros, retrouvés par les titres du même auteur. */
async function unnumbered(name, b) {
  const docs = (await olDocs(plain(`${name} ${surnameOf(b)}`), { limit: '40' })).filter((d) => sameAuthor(d, b.authors || []));
  return tomesFromTitles(name, docs.map((doc) => ({ title: doc.title, year: doc.first_publish_year, editions: doc.edition_count || 0, doc })));
}

/** La série d'un livre qui n'en indique pas : { ref, series, volume }, ou null. */
export async function seriesOf(b) {
  const own = parseTitle(b.title);
  if (own.volume != null) return { series: own.series, volume: own.volume, title: own.title };
  const known = listed(b);
  if (known) return { series: known.series, volume: known.volume };
  const r = await searchSeries(b); if (r) return r;
  // « Hunger Games 2 » : le nombre final est un tome si le reste du titre est bien le nom d'une série.
  const m = b.title.match(/^(.+?) (\d{1,2}|[IVX]+)$/); const volume = m && (ROMAN[m[2]] || Number(m[2]));
  if (!volume) return null;
  const first = await searchSeries({ ...b, title: m[1] });
  return first && norm(first.series) === norm(m[1]) ? { ...first, volume } : null;
}
async function searchSeries(b) {
  const surname = surnameOf(b);
  // « Millénium : Les hommes qui n'aimaient pas les femmes » : le vrai titre est parfois après le nom de la série.
  const parts = b.title.split(/\s*[:(),]\s*|\s+[-–—]\s+/).filter((t) => norm(t).length > 3);
  const ask = async (t) => (await olDocs(plain(`${t} ${surname}`), { limit: '10' })).filter((d) => sameAuthor(d, b.authors || []));
  let docs = await ask(b.title);
  if (!docs.length && parts.length > 1) docs = await ask(parts.at(-1));
  const titled = (d, t) => [d.title, d.editions?.docs?.[0]?.title].some((x) => x && norm(parseTitle(x).title) === norm(t));
  const exact = docs.filter((d) => titled(d, b.title));
  if (exact.length) {
    // Un coffret porte le même titre : impossible de savoir lequel c'est.
    if (exact.some((d) => (d.series_position || []).some((p) => /-/.test(p)))) return null;
    const r = exact.map(refOf).filter(Boolean).sort((x, y) => x.volume - y.volume)[0];
    if (r) return r;
  }
  const refs = parts.length > 1 ? docs.filter((d) => parts.some((t) => titled(d, t))).map(refOf).filter(Boolean) : [];
  if (new Set(refs.map((r) => `${r.ref}#${r.volume}`)).size === 1) return refs[0];
  // Google écrit souvent la série dans le titre : « La Passe-miroir (Livre 1) - Les Fiancés de l'hiver ».
  const hits = await google(`intitle:${plain(b.title)}${surname ? ` inauthor:${plain(surname)}` : ''}`, { langRestrict: 'fr' }).catch(() => []);
  const hit = hits.find((o) => o.volume != null && [b.title, parts.at(-1)].some((t) => norm(t) === norm(o.title)));
  if (hit) return { series: hit.series, volume: hit.volume };
  const names = titleParts(b.title);
  if (!b.authors?.length || !names.length || names.length > 2) return null;
  const tome = (await unnumbered(names[0], b)).find((t) => norm(t.title) === norm(names.at(-1)));
  return tome ? { series: names[0], volume: tome.volume } : null;
}

/** Titre propre à un tome, ou '' si le catalogue ne répète que la série et le numéro. */
function tomeTitle(raw, series, volume) {
  const p = parseTitle(raw.replace(/\s*\([^)]*\)\s*$/, (m) => (/\d/.test(m) ? m : ''))); const t = p.volume != null && p.title === label(p) ? '' : p.title;
  const bare = norm(t).replace(/\b(?:vol|volume|tome|n)\b/g, ' ').replace(/\b0+(?=\d)/g, '').replace(/\s+/g, ' ').trim();
  return [norm(series), `${norm(series)} ${volume}`, String(volume), ''].includes(bare) && !(volume === 1 && norm(t) === norm(series)) ? '' : t;
}

/** Les tomes d'une série : { ref, closed, tomes }. `closed` : liste complète, sans tome manquant à deviner. */
export async function tomesOf(b, ref) {
  let key = ref; const inBook = builtin(b); let weak = false;
  if (!key && b.title && norm(b.title) !== norm(label(b))) {
    const found = await searchSeries({ title: b.title, authors: b.authors }).catch((e) => { if (inBook) return null; throw e; });
    if (found?.ref && found.volume === b.volume && (inBook || norm(found.series) === norm(b.series))) key = found.ref;
  }
  const listOf = (k) => olDocs(`series_key:${plain(k)}`, { limit: '100' });
  let docs; let more = [];
  if (key) docs = await listOf(key).catch((e) => { if (!inBook) throw e; weak = true; return []; });
  else {
    const [ol, gb] = await Promise.allSettled([olDocs(`title:(${plain(b.series)} tome)`, { limit: '100' }),
      google(`intitle:"${plain(b.series)}"`, { langRestrict: 'fr', maxResults: '40' })]);
    if (ol.status === 'rejected' && gb.status === 'rejected') { if (!inBook) throw new Error('catalogues'); weak = true; }
    docs = (ol.value || []).filter((d) => sameAuthor(d, b.authors || []));
    more = (gb.value || []).filter((o) => sameAuthor({ author_name: o.authors }, b.authors || []));
    // La même série, avec la même numérotation, a parfois une liste plus complète.
    const twin = docs.map((d) => [refOf(d), fromOpenLibrary(d)]).find(([r, o]) => r && norm(r.series) === norm(b.series) && r.volume === o.volume)?.[0];
    if (twin) docs.push(...await listOf(twin.ref).catch(() => []));
  }
  const best = new Map();
  const keep = (t) => { if (t.rank > (best.get(t.volume)?.rank ?? -1)) best.set(t.volume, t); };
  for (const o of more) {
    if (norm(o.series) !== norm(b.series) || !Number.isInteger(o.volume)) continue;
    keep({ rank: 2 + (o.cover ? 0.4 : 0), volume: o.volume, title: tomeTitle(o.title, b.series, o.volume), cover: o.cover, pages: o.pages, isbn: o.isbn });
  }
  for (const doc of docs) {
    const o = fromOpenLibrary(doc); const r = refOf(doc);
    const volume = key ? (r?.ref === key ? r.volume : null) : (norm(o.series) === norm(b.series) ? o.volume : null);
    if (!Number.isInteger(volume)) continue;
    const lang = doc.editions?.docs?.[0]?.language;
    const rank = (!lang ? 1 : lang.includes('fre') ? 2 : 0) + (o.cover ? 0.5 : 0);
    // Une édition dans une autre langue ne donne pas son titre : l'original est plus parlant.
    const raw = (rank >= 1 && doc.editions?.docs?.[0]?.title) || (LATIN.test(doc.title) ? doc.title : '');
    const title = (key || rank >= 1) && (tomeTitle(raw, b.series, volume) || (key && LATIN.test(doc.title) ? tomeTitle(doc.title, b.series, volume) : ''));
    keep({ rank, volume, title: title || '', cover: o.cover, pages: o.pages, isbn: lang?.includes('fre') ? o.isbn : '' });
  }
  let closed = !!key && best.size > 1;
  if (best.size < 2 && !inBook) {
    const name = titleParts(b.series)[0] || b.series;
    const guessed = b.authors?.length ? await unnumbered(name, b) : [];
    for (const { volume, title, doc } of guessed) {
      const o = fromOpenLibrary(doc); keep({ rank: 0.5, volume, title, cover: o.cover, pages: o.pages, isbn: '' });
    }
    closed ||= guessed.length > 1;
  }
  inBook?.tomes.forEach((t) => { const o = best.get(t.volume) || {}; best.set(t.volume, { ...t, ...o, title: t.title || o.title || '' }); });
  const tomes = []; let end = 0;
  for (const { rank, ...t } of [...best.values()].sort((x, y) => x.volume - y.volume)) {
    if (t.volume - end > 50) break; // un numéro isolé très loin est une erreur de catalogue
    while (end + 1 < t.volume) tomes.push({ volume: (end += 1), title: '', cover: '', pages: null, isbn: '' });
    tomes.push(t); end = t.volume;
  }
  return { ref: key || '', closed: !!inBook || (closed && b.kind === 'roman'), tomes, ...(weak ? { weak } : {}) };
}

/** Livres proches des goûts, disponibles en français. */
export async function discover(queries) {
  const res = await Promise.allSettled(queries.map(async ({ type, value, kind }) => {
    const parts = ['language:fre'];
    if (type === 'author') parts.push(`author:"${plain(value)}"`);
    else {
      parts.push(`subject:"${SUBJECTS[value]}"`);
      if (KIND_SUBJECT[kind]) parts.push(`subject:"${KIND_SUBJECT[kind]}"`);
    }
    const books = await openLibrary(parts.join(' '), { sort: 'readinglog', limit: '12' });
    return books.filter((b) => b.authors.length && (b.volume == null || b.volume === 1) && !/bilingu|résumé|fiche de lecture/i.test(b.title)
      && (type === 'author' || (b.kind === kind && b.genres.includes(value))))
      .map((b, i) => ({ ...b, boost: 0.3 - i * 0.02 })); // les plus lus d'abord
  }));
  if (queries.length && res.every((r) => r.status === 'rejected')) throw new Error('catalogues');
  return res.flatMap((r) => r.value || []);
}
