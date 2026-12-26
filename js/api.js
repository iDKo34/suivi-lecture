import { cleanBook, guessGenres, guessKind, label, norm, parseTitle, titleParts, tomesFromTitles, validIsbn } from './logic.js';
import { SERIES } from './catalog.js';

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

function draft(raw) {
  const { series, volume, title } = parseTitle(raw.title);
  const { id, ...book } = cleanBook({ ...raw, title, series, volume });
  return book;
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
  return r && norm(r.series) === norm(b.series) && r.volume === b.volume ? { ...b, ref: r.ref } : b;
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

async function olDocs(q, extra = {}) {
  const params = new URLSearchParams({ q, fields: FIELDS, lang: 'fr', limit: '20', ...extra });
  const url = `https://openlibrary.org/search.json?${params}`;
  const data = await getJson(url, {}, 20000).catch(() => getJson(url, {}, 20000)); // le service a des ratés passagers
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

export async function byIsbn(raw) {
  const isbn = validIsbn(raw);
  if (!isbn) return null;
  const found = await both(google(`isbn:${isbn}`), openLibrary(`isbn:${isbn}`, { limit: '1' }));
  return found[0] ? { ...found[0], isbn } : null;
}

/** Couverture, pages et ISBN d'un livre précis, ou null s'il n'est pas au catalogue. */
export async function details(b) {
  const q = plain(b.series && b.volume != null ? `${b.series} tome ${b.volume}` : `${b.title} ${b.authors[0] || ''}`);
  const same = (o) => (b.volume != null ? o.volume === b.volume && norm(o.series) === norm(b.series) : norm(o.title) === norm(b.title));
  const hit = (await openLibrary(q)).filter(same).find((o) => o.cover);
  return hit ? { cover: hit.cover, pages: hit.pages, isbn: hit.isbn } : null;
}

// ---------- Séries ----------

const words = (names) => new Set(names.flatMap((n) => norm(n).split(' ')).filter((w) => w.length > 2));
/** Vrai si un auteur est commun, quel que soit l'ordre ou l'écriture du nom. */
function sameAuthor(doc, authors) {
  const mine = words(authors);
  return !mine.size || [...words([...(doc.author_name || []), ...(doc.author_alternative_name || [])])].some((w) => mine.has(w));
}

const surnameOf = (b) => (b.authors?.[0] || '').split(' ').pop();
/** Une série de la liste intégrée, d'après son nom ou celui d'un de ses tomes. */
function listed(b, name) {
  const parts = titleParts(name).map(norm); const head = parts[0]; const end = parts.at(-1);
  for (const [series, author, titles] of SERIES) {
    if (!sameAuthor({ author_name: [author] }, b.authors || [])) continue;
    const i = titles.findIndex((t) => norm(t) === end);
    if (i >= 0 && (parts.length === 1 || head === norm(series))) return { series, volume: i + 1, titles };
    if (parts.length === 1 && head === norm(series)) return { series, volume: null, titles };
  }
  return null;
}
/** Les tomes d'une série sans numéros, retrouvés par les titres du même auteur. */
async function unnumbered(name, b) {
  const docs = (await olDocs(plain(`${name} ${surnameOf(b)}`), { limit: '40' })).filter((d) => sameAuthor(d, b.authors || []));
  return tomesFromTitles(name, docs.map((doc) => ({ title: doc.title, year: doc.first_publish_year, editions: doc.edition_count || 0, doc })));
}

/** La série d'un livre qui n'en indique pas : { ref, series, volume }, ou null. */
export async function seriesOf(b) {
  const own = parseTitle(b.title);
  if (own.volume != null) return { series: own.series, volume: own.volume, title: own.title };
  const known = b.authors?.length && listed(b, b.title);
  if (known?.volume) return { series: known.series, volume: known.volume };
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
  let key = ref;
  if (!key && b.title && norm(b.title) !== norm(label(b))) {
    const found = await seriesOf({ title: b.title, authors: b.authors });
    if (found?.ref && found.volume === b.volume && norm(found.series) === norm(b.series)) key = found.ref;
  }
  const listOf = (k) => olDocs(`series_key:${plain(k)}`, { limit: '100' });
  let docs; let more = [];
  if (key) docs = await listOf(key);
  else {
    const [ol, gb] = await Promise.allSettled([olDocs(`title:(${plain(b.series)} tome)`, { limit: '100' }),
      google(`intitle:"${plain(b.series)}"`, { langRestrict: 'fr', maxResults: '40' })]);
    if (ol.status === 'rejected' && gb.status === 'rejected') throw new Error('catalogues');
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
  if (best.size < 2) {
    const name = titleParts(b.series)[0] || b.series; const inBook = b.authors?.length ? listed(b, b.series) : null;
    const guessed = b.authors?.length ? await unnumbered(name, b).catch((e) => { if (inBook) return []; throw e; }) : [];
    for (const { volume, title, doc } of guessed) {
      const o = fromOpenLibrary(doc); keep({ rank: 0.5, volume, title, cover: o.cover, pages: o.pages, isbn: '' });
    }
    inBook?.titles.forEach((title, i) => best.set(i + 1, { cover: '', pages: null, isbn: '', ...best.get(i + 1), rank: 3, volume: i + 1, title }));
    closed ||= !!inBook || guessed.length > 1;
  }
  const tomes = []; let end = 0;
  for (const { rank, ...t } of [...best.values()].sort((x, y) => x.volume - y.volume)) {
    if (t.volume - end > 50) break; // un numéro isolé très loin est une erreur de catalogue
    while (end + 1 < t.volume) tomes.push({ volume: (end += 1), title: '', cover: '', pages: null, isbn: '' });
    tomes.push(t); end = t.volume;
  }
  return { ref: key || '', closed: closed && b.kind === 'roman', tomes };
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
