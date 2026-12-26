import { cleanBook, guessGenres, guessKind, norm, parseTitle, validIsbn } from './logic.js';

const FIELDS = 'key,title,author_name,author_alternative_name,cover_i,subject,publisher,number_of_pages_median,editions,editions.title,editions.cover_i,editions.isbn,editions.language,editions.publisher';
const SUBJECTS = {
  Fantasy: 'fantasy', 'Science-fiction': 'science fiction', Policier: 'detective and mystery stories', Horreur: 'horror',
  Aventure: 'adventure', Historique: 'historical fiction', Romance: 'romance', Humour: 'humor',
  'Super-héros': 'superheroes', Contemporain: 'fiction', Classique: 'classic literature', Essai: 'essays',
};
const KIND_SUBJECT = { manga: 'manga', bd: 'comics', comic: 'comics' };

async function getJson(url, options = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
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
function fromOpenLibrary(doc) {
  const ed = doc.editions?.docs?.[0] || {};
  const subjects = doc.subject || [];
  const cover = ed.cover_i || doc.cover_i;
  return draft({
    title: ed.title || doc.title, authors: authorNames(doc),
    kind: guessKind(subjects.slice(0, 40), [ed.publisher].flat().join(' '), doc.number_of_pages_median),
    genres: guessGenres(subjects.slice(0, 40)), pages: doc.number_of_pages_median,
    isbn: (ed.isbn || []).find((i) => i.length === 13) || ed.isbn?.[0],
    cover: cover > 0 ? `https://covers.openlibrary.org/b/id/${cover}-M.jpg` : '',
  });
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

async function openLibrary(q, extra = {}) {
  const params = new URLSearchParams({ q, fields: FIELDS, lang: 'fr', limit: '20', ...extra });
  const url = `https://openlibrary.org/search.json?${params}`;
  const data = await getJson(url).catch(() => getJson(url)); // le service a des ratés passagers
  const docs = (data.docs || []).filter((d) => d.title);
  docs.forEach(authorNames); // premier passage : choisit une transcription commune
  return docs.map(fromOpenLibrary);
}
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
    const k = `${norm(b2.series || b2.title)}#${b2.volume ?? ''}|${norm(b2.authors[0])}`;
    const prev = seen.get(k);
    if (!prev) seen.set(k, b2);
    else for (const f of ['cover', 'pages', 'isbn']) prev[f] ||= b2[f];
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
