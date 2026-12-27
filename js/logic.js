// Règles de l'appli, sans affichage ni réseau : tout ici est testable avec `npm test`.

export const STATUSES = { encours: 'En cours', alire: 'À lire', lu: 'Lu', abandonne: 'Abandonné' };
export const KINDS = { roman: 'Roman', bd: 'BD', manga: 'Manga', comic: 'Comics' };
export const GENRES = [
  'Fantasy', 'Science-fiction', 'Policier', 'Horreur', 'Aventure', 'Historique',
  'Romance', 'Humour', 'Super-héros', 'Contemporain', 'Classique', 'Essai',
];

const DAY = 86400000;

// ---------- Exemplaires : le même livre en papier, en epub, ou les deux ----------

export const FORMATS = { papier: 'Papier', epub: 'Epub' };
/** Les exemplaires d'une fiche : { papier: true } possédé, { epub: false } à acheter. Lit aussi l'ancienne forme, `format` et `owned`. */
export function copiesOf(b) {
  const own = Object.keys(FORMATS).filter((f) => typeof b?.copies?.[f] === 'boolean').map((f) => [f, b.copies[f]]);
  return own.length ? Object.fromEntries(own) : { [b?.format === 'epub' ? 'epub' : 'papier']: b?.owned !== false };
}
/** Les champs d'une fiche pour ces exemplaires. `owned` : j'en possède au moins un, donc je peux le lire. */
export function withCopies(copies) {
  const all = Object.keys(copies);
  return { copies, format: all.find((f) => copies[f]) || all[0], owned: all.some((f) => copies[f]) };
}
/** Ajoute des exemplaires à ceux d'une fiche ; un exemplaire possédé le reste. */
export const addCopies = (b, more) => {
  const mine = copiesOf(b);
  return copiesOf({ copies: Object.fromEntries(Object.keys(FORMATS).map((f) => [f, mine[f] || (more[f] ?? mine[f])])) });
};
export const sameCopies = (x, y) => Object.keys(FORMATS).every((f) => x[f] === y[f]);
/** « papier et epub », « papier, epub à acheter ». */
export function copiesText(b) {
  const copies = copiesOf(b); const have = Object.keys(copies).filter((f) => copies[f]); const buy = Object.keys(copies).filter((f) => !copies[f]);
  if (!have.length) return `${buy.join(' et ')}, à acheter`;
  return [have.join(' et '), ...buy.map((f) => `${f} à acheter`)].join(', ');
}
/** Le papier et l'epub ont chacun leur ISBN : `isbns` garde ceux des autres éditions de la même fiche. */
export const hasIsbn = (b, isbn) => !!isbn && (b.isbn === isbn || !!b.isbns?.includes(isbn));

export const norm = (s) => String(s ?? '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export const bookKey = (b) => (b.series && b.volume != null
  ? `${norm(b.series)}#${b.volume}`
  : `${norm(b.title)}|${norm(b.authors?.[0])}`);

export const label = (b) => {
  if (!b.series) return b.title;
  if (b.volume == null) return b.title || b.series;
  return `${b.series}, tome ${b.volume}`;
};

/** « One Piece, tome 3 : L'orage » → { series, volume, title } */
export const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
export function parseTitle(raw) {
  const text = String(raw ?? '').replace(/\s+/g, ' ').replace(/\b([LDldQq]u?['’]) /g, '$1').trim()
    // « One Piece - Édition originale » et « Dune - Collector » restent One Piece et Dune.
    .replace(/\s*[-–(]\s*(?:[ée]dition|collector|illustr[ée]|annot[ée]|int[ée]grale collector)[^,)]*\)?/i, '')
    .replace(/\b(tome) ([IVX]+)\b/i, (all, t, r) => (ROMAN[r.toUpperCase()] ? `${t} ${ROMAN[r.toUpperCase()]}` : all))
    .replace(/^(\D+) 0(\d)$/, '$1, tome $2')
    .replace(/^(.+) \((\d{1,3})\)$/, '$1, tome $2');
  const m = text.match(/^(.+?)[\s,:(\[–—-]+(?:tome|livre|vol(?:ume)?\.?|t\.?|n°|#)\s*(\d{1,3})(?!\d)\)?\]?(.*)$/i);
  if (!m) return { title: text, series: '', volume: null };
  const series = m[1].replace(/[\s,:(–—-]+(?:tome)?[\s,:(–—-]*$/i, '');
  const rest = m[3].replace(/^[\s,:.)\]–—-]+/, '').replace(/^\(.*\)$/, '').trim();
  return { title: rest || `${series}, tome ${Number(m[2])}`, series, volume: Number(m[2]) };
}

export function validIsbn(raw) {
  const s = String(raw ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
    return sum % 10 === 0 ? s : null;
  }
  if (/^\d{9}[\dX]$/.test(s)) {
    const sum = [...s].reduce((t, c, i) => t + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
    return sum % 11 === 0 ? s : null;
  }
  return null;
}

// ---------- Séries lues dans les titres ----------

const FRANCHISE = /^(?:star wars|la guerre des [ée]toiles|star trek|marvel|dc comics|warhammer 40[ .]?000)\b[\s:,–—-]*(?=\S)/i;
// Sans ponctuation, « Marvel Zombies » est un vrai nom : on n'enlève alors l'univers que si le reste est une série connue.
export const UNIVERSE = /^(?:star wars|la guerre des [ée]toiles|star trek|marvel|dc comics|warhammer 40[ .]?000)\s*[:,–—-]\s*(?=\S)/i;
export const UNIVERSE_WORD = FRANCHISE;
/** « Star Wars - Thrawn : Alliances » → ['Thrawn', 'Alliances'] : l'univers n'est pas la série. */
export function titleParts(raw) {
  const text = String(raw ?? '').replace(/\s*\([^)]*\)/g, '').trim().replace(FRANCHISE, '');
  return text.split(/\s*:\s*|\s+[-–—]\s+/).map((s) => s.trim()).filter(Boolean);
}
/**
 * Reconnaît une série sans numéros : « Thrawn », puis « Thrawn : Alliances », « Thrawn : Trahison », du même auteur.
 * `works` : [{ title, year, editions }]. Renvoie les tomes dans l'ordre de parution, ou [] au moindre doute.
 */
export function tomesFromTitles(name, works) {
  const key = norm(name); const byName = new Map();
  for (const w of works) {
    const [head, sub = '', ...rest] = titleParts(w.title);
    if (norm(head) !== key || rest.length || !w.year || w.editions < 3) continue; // trop peu d'éditions : souvent un produit dérivé
    if (/omnibus|coffret|box|graphic novel|roman graphique|int[ée]grale|collection|guide|companion/i.test(w.title)) continue;
    const old = byName.get(norm(sub));
    if (!old || w.year < old.year) byName.set(norm(sub), { ...w, sub });
  }
  const list = [...byName.values()].sort((a, b) => a.year - b.year);
  if (list.length < 2 || new Set(list.map((w) => w.year)).size < list.length) return [];
  if (byName.has('') && list[0].sub) return []; // le titre nu doit ouvrir la série
  return list.map((w, i) => ({ ...w, volume: i + 1, title: w.sub || name }));
}

const GENRE_RULES = [
  ['Super-héros', /super.?h[eé]ro|marvel|dc comics|batman|spider.?man/i],
  ['Science-fiction', /science.?fiction|dystop|cyberpunk|space opera/i],
  ['Fantasy', /fantas[yt]|magic|magie|wizard|dragon/i],
  ['Policier', /polic|detective|myster|crime|thriller|suspense/i],
  ['Horreur', /horr|vampire|zombie|ghost/i],
  ['Romance', /romance|love stor|amour/i],
  ['Humour', /humou?r|comique/i],
  ['Historique', /histori/i],
  ['Aventure', /adventure|aventure|pirate/i],
  ['Essai', /essay|essai|philosoph|biograph/i],
];
export function guessGenres(subjects = []) {
  // Les catalogues collent des sujets un peu partout : on garde les genres les plus cités.
  return GENRE_RULES.map(([g, re]) => [g, subjects.filter((s) => re.test(s)).length]).filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1]).map(([g]) => g).slice(0, 2);
}
export function guessKind(subjects = [], extra = '', pages = 0) {
  const text = `${subjects.join(' | ')} | ${extra}`;
  if (/manga|shonen|sh[oō]nen|shojo|seinen|gl[eé]nat manga|kana|ki-oon|pika|kurokawa/i.test(text)) return 'manga';
  if (/marvel|dc comics|urban comics|super.?hero/i.test(text)) return 'comic';
  if (/dargaud|dupuis|delcourt|lombard|gl[eé]nat|bamboo|soleil/i.test(extra)) return 'bd';
  // Un roman adapté en BD porte aussi le sujet « comics » : la longueur départage.
  if (/bandes? dessin|comic|graphic novel/i.test(text) && !(pages > 200)) return 'bd';
  return 'roman';
}

export function progress(b) {
  if (b.status === 'lu') return 100;
  if (b.unit === 'pct') return clamp(Math.round(b.pct || 0), 0, 100);
  return b.pages ? clamp(Math.round(((b.page || 0) / b.pages) * 100), 0, 100) : 0;
}
export const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

/** Applique un changement de statut avec les dates qui vont avec. */
export function withStatus(b, status, now = Date.now()) {
  const next = { ...b, status };
  if (status === 'alire') Object.assign(next, { startedAt: null, finishedAt: null, page: 0, pct: 0 });
  if (status === 'encours') Object.assign(next, { startedAt: b.startedAt || now, finishedAt: null });
  if (status === 'lu') Object.assign(next, { startedAt: b.startedAt || now, finishedAt: b.finishedAt || now, page: b.pages || b.page || 0, pct: 100 });
  if (status === 'abandonne') next.finishedAt = null;
  if (status !== 'lu') delete next.readYear;
  // Relire un livre terminé repart de zéro.
  if (status === 'encours' && b.status === 'lu') Object.assign(next, { page: 0, pct: 0, startedAt: now });
  next.updatedAt = now;
  return next;
}

// ---------- Jours de lecture ----------

/** Le jour local d'une date, « 2026-12-26 ». */
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Note un jour de lecture dans la liste, une seule fois. */
export function markDay(days, at = Date.now()) { const k = dayKey(at); if (!days.includes(k)) days.push(k); }

// ---------- Widget Android ----------

/** Ce que le widget affiche : les livres en cours, le plus récent d'abord. */
export const widgetBooks = (books) => books.filter((b) => b.status === 'encours').sort((a, b) => b.updatedAt - a.updatedAt)
  .map((b) => ({ id: b.id, title: label(b), unit: b.unit, page: b.page || 0, pages: b.pages || 0, pct: b.pct || 0, cover: b.cover }));

/** Reporte les avancées faites depuis le widget ; ignore celles qui ne valent plus. `days` reçoit les jours de lecture. */
export function applyWidget(books, updates, days = []) {
  let changed = false;
  for (const u of Array.isArray(updates) ? updates : []) {
    const i = books.findIndex((b) => b.id === u?.id && b.status === 'encours');
    if (i < 0 || !Number.isInteger(u.value) || u.value < 0) continue;
    // Une progression modifiée dans l'appli après l'appui garde le dernier mot.
    if (!(u.at > books[i].updatedAt)) continue;
    const b = books[i];
    if (u.value > (u.unit === 'pct' ? b.pct : b.page)) markDay(days, u.at);
    if (u.unit === 'pct') books[i] = { ...b, unit: 'pct', pct: Math.min(100, u.value), updatedAt: u.at };
    else books[i] = { ...b, unit: 'pages', page: b.pages ? Math.min(b.pages, u.value) : u.value, updatedAt: u.at };
    changed = true;
  }
  return changed;
}

// ---------- Temps de lecture ----------

export const MIN_TIMED = 300; // secondes de lecture avant d'annoncer une vitesse
const cleanSession = (s) => {
  const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
  if (!s || typeof s.id !== 'string' || !/^[\w-]{1,80}$/.test(s.id) || !whole(s.sec, 86400) || s.sec < 60 || !whole(s.from, 20000) || !whole(s.to, 20000) || !(s.at > 0 && s.at < 1e14)) return null;
  return { id: s.id, at: s.at, sec: s.sec, from: s.from, to: s.to, unit: s.unit === 'pct' ? 'pct' : 'pages' };
};
/** Ajoute à `sessions` les séances finies sur le widget. Sans page d'arrivée (livre fini dans l'appli), celle de la fiche compte. */
export function applySessions(sessions, books, list, days = []) {
  let changed = false;
  for (const s of Array.isArray(list) ? list : []) {
    const b = books.find((x) => x.id === s?.id);
    if (!b) continue;
    const reached = s.unit === 'pct' ? (b.status === 'lu' ? 100 : b.pct) : (b.status === 'lu' && b.pages) || b.page;
    const ok = cleanSession({ ...s, to: s.to ?? reached ?? s.from });
    if (!ok) continue;
    sessions.push(ok); markDay(days, ok.at); changed = true;
  }
  return changed;
}
/** Temps passé sur un livre et vitesse, dans l'unité de sa progression. `sec` et `read` : seulement les séances où il a avancé. */
export function bookTime(sessions, b) {
  const mine = sessions.filter((s) => s.id === b.id);
  let sec = 0; let read = 0;
  for (const s of mine) {
    const by = s.unit === b.unit ? 1 : !b.pages ? 0 : b.unit === 'pct' ? 100 / b.pages : b.pages / 100;
    const n = (s.to - s.from) * by;
    if (n > 0) { sec += s.sec; read += n; }
  }
  const sure = sec >= MIN_TIMED && read > 0; const end = b.unit === 'pct' ? 100 : b.pages || 0; const at = (b.unit === 'pct' ? b.pct : b.page) || 0;
  return { count: mine.length, total: mine.reduce((t, s) => t + s.sec, 0), sec, read, rate: sure ? (read * 3600) / sec : 0, left: sure && b.status === 'encours' && end > at ? ((end - at) * sec) / read : 0 };
}
/** Une année de séances ; la vitesse ne compte que les livres dont on connaît les pages. */
export function yearTime(sessions, books, year) {
  const mine = sessions.filter((s) => new Date(s.at).getFullYear() === year);
  let sec = 0; let pages = 0;
  for (const s of mine) {
    const n = s.unit === 'pct' ? ((s.to - s.from) * (books.find((b) => b.id === s.id)?.pages || 0)) / 100 : s.to - s.from;
    if (n > 0) { sec += s.sec; pages += n; }
  }
  return { count: mine.length, total: mine.reduce((t, s) => t + s.sec, 0), rate: sec >= MIN_TIMED ? (pages * 3600) / sec : 0 };
}
export function duration(sec) {
  const m = Math.round(sec / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}\u00a0h${m % 60 ? `\u00a0${String(m % 60).padStart(2, '0')}` : ''}`;
}
/** Même arrondi que le widget (Timer.java). */
export function about(sec) {
  const step = sec < 3600 ? 5 : sec < 3 * 3600 ? 15 : sec < 20 * 3600 ? 30 : 60;
  return duration(Math.max(1, Math.round(sec / 60 / step)) * step * 60);
}

// ---------- Goûts ----------

function opinion(b) {
  if (b.status === 'abandonne') return b.rating ? Math.min(b.rating - 3, -1) : -1.5;
  return b.rating ? b.rating - 3 : 0;
}
function features(b) {
  return [
    ...(b.authors || []).map((a) => ['a', norm(a)]),
    ...(b.genres || []).map((g) => ['g', g]),
    ['k', b.kind],
  ].filter(([, v]) => v);
}

export function taste(books) {
  const map = new Map();
  for (const b of books) {
    const w = opinion(b);
    if (!w) continue;
    for (const [t, v] of features(b)) {
      const k = `${t}:${v}`;
      const e = map.get(k) || { sum: 0, n: 0, best: null };
      e.sum += w; e.n += 1;
      if (w > 0 && (!e.best || w > opinion(e.best))) e.best = b;
      map.set(k, e);
    }
  }
  return map;
}

const WEIGHT = { a: 1.6, g: 1, k: 0.5 };
export function affinity(item, profile) {
  let score = 0; let why = null; let whyGain = 0;
  const genreCount = Math.max(1, item.genres?.length || 0);
  for (const [t, v] of features(item)) {
    const e = profile.get(`${t}:${v}`);
    if (!e) continue;
    const gain = WEIGHT[t] * (e.sum / (e.n + 1)) / (t === 'g' ? genreCount : 1);
    score += gain;
    if (gain > whyGain && e.best) { whyGain = gain; why = { type: t, value: v, book: e.best }; }
  }
  return { score, why };
}

const quoted = (b) => `«\u00a0${label(b)}\u00a0»`;
const stars = (n) => `${n} étoile${n > 1 ? 's' : ''}`;
const praise = (b) => `${quoted(b)}, noté ${stars(b.rating)}`;
function whyText(why) {
  if (!why) return '';
  if (why.type === 'a') return `Du même auteur que ${praise(why.book)}.`;
  if (why.type === 'g') return `${why.value}, comme ${praise(why.book)}.`;
  return `${KINDS[why.value]}, comme ${praise(why.book)}.`;
}
function waited(ts, now) {
  const d = Math.floor((now - ts) / DAY);
  if (d < 14) return '';
  return d < 60 ? `${Math.floor(d / 7)} semaines` : `${Math.floor(d / 30)} mois`;
}

// ---------- Séries ----------

export function seriesMap(books) {
  const map = new Map();
  for (const b of books) {
    if (!b.series || b.volume == null) continue;
    const k = norm(b.series);
    if (!map.has(k)) map.set(k, { key: k, name: b.series, books: [] });
    map.get(k).books.push(b);
  }
  for (const s of map.values()) s.books.sort((x, y) => x.volume - y.volume);
  return map;
}

export const bySeries = (a, b) => norm(a.series || a.title).localeCompare(norm(b.series || b.title)) || (a.volume ?? 0) - (b.volume ?? 0);
/** Range les livres par nom : un livre à deux noms est dans les deux groupes ; ceux qui n'en ont pas finissent sous `none`. */
export function groupBooks(books, namesOf, none) {
  const map = new Map(); const rest = [];
  for (const b of books) {
    const names = new Map((namesOf(b) || []).filter((n) => norm(n)).map((n) => [norm(n), n]));
    if (!names.size) rest.push(b);
    for (const [key, name] of names) { if (!map.has(key)) map.set(key, { key, name, books: [] }); map.get(key).books.push(b); }
  }
  const list = [...map.values()].sort((x, y) => x.key.localeCompare(y.key));
  return rest.length ? [...list, { key: '-', name: none, books: rest }] : list;
}
// ---------- Liste de courses : les livres papier à acheter ----------

/** « 1 à 20 », « 1, 3 et 5 à 7 » : des numéros de tomes en clair. */
export function ranges(volumes) {
  const runs = [];
  for (const v of [...new Set(volumes)].sort((a, b) => a - b)) { const r = runs[runs.length - 1]; if (r && v === r[1] + 1) r[1] = v; else runs.push([v, v]); }
  const words = runs.flatMap(([a, b]) => (a === b ? [`${a}`] : b === a + 1 ? [`${a}`, `${b}`] : [`${a} à ${b}`]));
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} et ${words[words.length - 1]}` : words[0] || '';
}
/** « Tu as les tomes 1 à 20 ». */
export function ownedText(books) {
  const mine = books.filter((b) => b.owned && b.volume != null).map((b) => b.volume);
  return !mine.length ? 'Tu n’as encore aucun tome' : new Set(mine).size > 1 ? `Tu as les tomes ${ranges(mine)}` : `Tu as le tome ${mine[0]}`;
}
/**
 * Ce qu'il y a à trouver en librairie. `bought` : les fiches achetées aujourd'hui, gardées à leur place pour pouvoir revenir en arrière.
 * { left, series: [{ key, name, books, cells: [{ book, state: 'eu' | 'acheter' | 'achete' }] }], lone, epub }
 */
export function shopping(books, bought = []) {
  const stateOf = (b) => { const c = copiesOf(b); return c.papier === false ? 'acheter' : c.papier && bought.includes(b.id) ? 'achete' : b.owned ? 'eu' : ''; };
  const wanted = (b) => ['acheter', 'achete'].includes(stateOf(b));
  const series = [...seriesMap(books).values()].filter((s) => s.books.some(wanted)).sort((a, b) => a.key.localeCompare(b.key)).map((s) => {
    const cells = s.books.map((book) => ({ book, state: stateOf(book) })).filter((c) => c.state);
    // Quatre tomes possédés avant le premier à trouver suffisent à se repérer dans une longue série.
    const first = cells.findIndex((c) => c.state !== 'eu');
    return { ...s, cells: cells.slice(Math.max(0, first - 4)) };
  });
  return {
    left: books.filter((b) => stateOf(b) === 'acheter').length, series,
    lone: books.filter((b) => (!b.series || b.volume == null) && wanted(b)).sort(bySeries).map((book) => ({ book, state: stateOf(book) })),
    epub: books.filter((b) => !wanted(b) && copiesOf(b).epub === false).sort(bySeries),
  };
}
/** Que répondre devant un livre papier déjà sur une fiche : 'deja', 'liste' (à acheter) ou 'epub' (je ne l'ai qu'en epub, ou l'epub est à acheter). */
export function verdict(b) { const { papier } = copiesOf(b); return papier ? 'deja' : papier === false ? 'liste' : 'epub'; }

/** Une pile par série, dans l'ordre reçu ; un livre hors série a la sienne. */
export function pilesOf(books) {
  const map = new Map();
  for (const b of books) {
    const inSeries = b.series && b.volume != null; const id = inSeries ? `s:${norm(b.series)}` : `b:${b.id}`;
    if (!map.has(id)) map.set(id, { key: inSeries ? norm(b.series) : '', name: b.series, books: [] });
    map.get(id).books.push(b);
  }
  return [...map.values()];
}

/**
 * Le tome à lire après le dernier tome lu ou en cours, ou null si la série est finie ou abandonnée.
 * `lists` : les tomes connus des catalogues, par série ({ closed, tomes }).
 */
export function nextInSeries(series, totals = {}, lists = {}) {
  const { books } = series;
  const read = books.filter((b) => b.status === 'lu' || b.status === 'encours');
  if (!read.length) return null;
  const last = read[read.length - 1];
  if (books.some((b) => b.status === 'abandonne' && b.volume >= last.volume)) return null;
  const volume = Math.floor(last.volume) + 1;
  const owned = books.find((b) => b.volume > last.volume && b.volume <= volume);
  if (owned) return { item: owned, last, known: true };
  if (totals[series.key] && volume > totals[series.key]) return null;
  const list = lists[series.key];
  // Une liste complète qui s'arrête là : pas de tome 8 imaginaire à Harry Potter.
  if (!totals[series.key] && list?.closed && !list.tomes.some((t) => t.volume > last.volume)) return null;
  return { known: false, last, item: tomeItem(series.name, volume, last, list) };
}

/** Un tome pas encore dans l'appli, décrit par le catalogue et par un tome voisin. */
export function tomeItem(name, volume, near, list) {
  const t = list?.tomes.find((o) => o.volume === volume) || {};
  return {
    title: t.title || `${name}, tome ${volume}`, series: name, volume, authors: near.authors || [],
    kind: near.kind, genres: near.genres || [], format: near.format, owned: false,
    cover: t.cover || '', pages: t.pages || null, isbn: t.isbn || '',
  };
}

/** Les tomes d'une série absents de l'appli, sans noyer les tiens dans une série de cent tomes. */
export function missingTomes(books, list) {
  const mine = books.map((b) => b.volume);
  const all = (list?.tomes || []).filter((t) => !mine.includes(t.volume));
  if (all.length <= 20 || !mine.length) return all.slice(0, 20);
  return all.filter((t) => t.volume >= Math.min(...mine) - 3 && t.volume <= Math.max(...mine) + 10);
}

/** Comme `missingTomes`, plus les trous que les catalogues ignorent : avant ton dernier tome, et jusqu'au dernier de la série s'il est connu. */
export function absentTomes(books, list, total) {
  const mine = books.map((b) => b.volume); const known = missingTomes(books, list).filter((t) => !total || t.volume <= total);
  const max = Math.max(...mine); const from = Math.max(1, Math.floor(Math.min(...mine)) - 3); const to = Math.min(total || max, max + 10);
  const start = to <= 30 ? 1 : from;
  for (let v = start; v <= to; v++) if (!mine.includes(v) && !known.some((t) => t.volume === v)) known.push({ volume: v, title: '' });
  return known.sort((a, b) => a.volume - b.volume);
}

// ---------- Recommandations ----------

/**
 * Trois choix au plus : d'abord la suite directe de ta lecture en cours ou de la dernière finie, puis un livre de la pile, une découverte, puis les meilleurs restants.
 * `after` : livre qu'on vient de finir ; sa suite passe alors avant toute autre.
 */
export function recommend({ books, totals = {}, dismissed = {}, catalog = [], lists = {} }, { after = null, now = Date.now(), count = 3 } = {}) {
  const profile = taste(books);
  const hidden = (item) => (dismissed[bookKey(item)] || 0) > now;
  const series = seriesMap(books);
  const pool = [];
  const nextIds = new Set();

  for (const s of series.values()) {
    const n = nextInSeries(s, totals, lists);
    if (!n) continue;
    if (n.known) nextIds.add(n.item.id);
    const isAfter = after && norm(after.series) === s.key;
    if (hidden(n.item)) continue;
    const lastOpinion = opinion(n.last);
    if (lastOpinion < 0) continue; // tome mal noté : on n'insiste pas
    const reading = s.books.filter((b) => b.status === 'encours');
    const named = n.item.title && norm(n.item.title) !== norm(label(n.item)) ? `«\u00a0${n.item.title}\u00a0», la` : 'La';
    const rated = n.last.rating ? ` après le tome ${n.last.volume}, noté ${stars(n.last.rating)}` : ` après le tome ${n.last.volume}`;
    pool.push({
      source: 'suite', item: n.item, known: n.known,
      turn: isAfter ? 2 : reading.length ? 1 : 0,
      at: Math.max(...(reading.length ? reading.map((b) => b.updatedAt) : s.books.filter((b) => b.status === 'lu').map((b) => b.finishedAt || 0))),
      score: 1 + lastOpinion + affinity(n.item, profile).score * 0.5 + (n.known && n.item.owned && !away(n.item) ? 0.6 : 0),
      reason: `${named} suite de ${n.last.status === 'encours' ? 'ta lecture en cours' : `ta série${rated}`}.${!n.known || !n.item.owned ? '' : away(n.item) ? ` Il est chez ${n.item.loan.to}.` : ' Tu l’as déjà.'}`,
    });
  }

  for (const b of books) {
    if (b.status !== 'alire' || nextIds.has(b.id) || hidden(b) || away(b)) continue;
    const s = b.series && b.volume != null ? series.get(norm(b.series)) : null;
    // Jamais un tome 4 si le 3 n'est pas lu, ni la suite d'une série laissée en route.
    if (s && s.books.some((o) => o.volume < b.volume && o.status !== 'lu')) continue;
    if (s && s.books.some((o) => o.status === 'encours' || o.status === 'abandonne')) continue;
    if (s && s.books.some((o) => o.status === 'lu' && opinion(o) < 0)) continue;
    const { score, why } = affinity(b, profile);
    const wait = waited(b.addedAt || now, now);
    const tail = wait ? `Dans ta pile depuis ${wait}.` : '';
    pool.push({
      source: 'pile', item: b, known: true, tail, reason: [whyText(why), tail || (why ? '' : 'Il t’attend dans ta pile à lire.')].filter(Boolean).join(' '),
      score: score + (b.owned ? 0.5 : 0) + Math.min(0.5, (now - (b.addedAt || now)) / DAY / 180),
    });
  }

  const have = new Set(books.flatMap((b) => [bookKey(b), norm(b.title), norm(b.series)]).filter(Boolean));
  const kinds = new Set(books.map((b) => b.kind));
  for (const c of catalog) {
    if (hidden(c) || have.has(bookKey(c)) || have.has(norm(c.title)) || (c.series && have.has(norm(c.series)))) continue;
    const { score, why } = affinity(c, profile);
    if (score < -0.3) continue;
    pool.push({
      source: 'decouverte', item: c, known: false, tail: c.pitch,
      score: score + (c.boost || 0) + (kinds.has(c.kind) ? 0.2 : 0) - (kinds.size && !kinds.has(c.kind) ? 0.4 : 0),
      reason: [whyText(why) || 'Une valeur sûre pour démarrer, tes notes affineront la suite.', c.pitch].filter(Boolean).join(' '),
    });
  }

  pool.sort((x, y) => y.score - x.score || norm(x.item.title).localeCompare(norm(y.item.title)));
  const picked = [];
  const usedSeries = new Set();
  const take = (c) => {
    if (!c || picked.length >= count || picked.includes(c)) return;
    const sk = norm(c.item.series) || bookKey(c.item);
    if (usedSeries.has(sk)) return;
    usedSeries.add(sk); picked.push(c);
  };
  take(pool.filter((c) => c.source === 'suite').sort((x, y) => y.turn - x.turn || y.at - x.at || y.score - x.score)[0]);
  for (const source of ['pile', 'decouverte']) {
    if (!picked.some((p) => p.source === source)) take(pool.find((c) => c.source === source));
  }
  pool.forEach(take);
  return picked;
}

const SHORT = 250;
/** Se lit vite. Sans nombre de pages, on se fie au type : une BD, un manga ou un comics est court, un roman reste écarté. */
const isShort = (b) => (b.pages ? b.pages < SHORT : b.kind !== 'roman');

/** Les livres proches de `book`, par l'auteur ou le genre, du plus proche au moins proche. La raison parle alors de `book`. */
function likeBook(picks, book) {
  const profile = taste([book]); const series = norm(book.series);
  return picks.filter((p) => !series || norm(p.item.series) !== series)
    .map((p) => ({ p, ...affinity(p.item, profile) }))
    .filter((x) => x.why && x.why.type !== 'k')
    .sort((x, y) => y.score - x.score)
    .map(({ p, why }) => (p.source === 'suite' ? p : { ...p, reason: [whyText(why), p.tail].filter(Boolean).join(' ') }));
}

/**
 * Les propositions rangées par envie : [{ key, name, list }]. Une envie sans livre n'apparaît pas.
 * « Un peu de tout » alterne les sources, pour que l'une ne cache pas les autres.
 */
export function moods(picks, books) {
  const from = (s) => picks.filter((p) => p.source === s);
  const lanes = [from('pile'), from('decouverte'), from('suite')];
  const mixed = picks.flatMap((_, i) => lanes.map((l) => l[i]).filter(Boolean));
  const loved = books.filter((b) => b.status === 'lu' && b.rating >= 4)
    .sort((x, y) => y.rating - x.rating || (y.finishedAt || 0) - (x.finishedAt || 0));
  let like = null;
  for (const b of loved) { const list = likeBook(picks, b); if (list.length >= 3) { like = { name: `Comme ${b.series || b.title}`, list }; break; } }
  return [
    { key: 'tout', name: 'Un peu de tout', list: mixed },
    { key: 'court', name: 'Court', list: mixed.filter((p) => isShort(p.item)) },
    { key: 'comme', name: like?.name, list: like?.list || [] },
    { key: 'series', name: 'Mes séries', list: from('suite') },
    { key: 'pile', name: 'Ma pile', list: picks.filter((p) => p.known) },
    { key: 'nouveau', name: 'Nouveau', list: from('decouverte') },
  ].filter((m) => m.list.length);
}

/** Ce qu'on demande au catalogue en ligne, d'après les goûts. */
export function discoveryQueries(books) {
  const rows = [...taste(books)].map(([k, e]) => ({ type: k[0], value: k.slice(2), score: e.sum / (e.n + 1), best: e.best }))
    .filter((r) => r.score > 0).sort((a, b) => b.score - a.score);
  const authors = rows.filter((r) => r.type === 'a').slice(0, 2)
    .map((r) => ({ type: 'author', value: r.best.authors.find((a) => norm(a) === r.value) || r.value, kind: r.best.kind }));
  const genres = rows.filter((r) => r.type === 'g').slice(0, 2)
    .map((r) => ({ type: 'genre', value: r.value, kind: r.best.kind }));
  return [...authors, ...genres];
}

// ---------- Statistiques ----------

/** L'année de lecture : celle de la date de fin, sinon celle que Mat a donnée. 0 : lu une autre année, on ne redemande pas. */
export const yearRead = (b) => (b.finishedAt ? new Date(b.finishedAt).getFullYear() : b.readYear ?? null);

export function stats(books, year) {
  const done = books.filter((b) => b.status === 'lu' && yearRead(b) === year);
  const months = Array(12).fill(0);
  done.filter((b) => b.finishedAt).forEach((b) => { months[new Date(b.finishedAt).getMonth()] += 1; });
  const rated = done.filter((b) => b.rating);
  const kinds = Object.keys(KINDS).map((k) => ({ kind: k, n: done.filter((b) => b.kind === k).length }))
    .filter((k) => k.n).sort((a, b) => b.n - a.n);
  return {
    count: done.length, months, kinds,
    pages: done.reduce((t, b) => t + (b.pages || 0), 0),
    average: rated.length ? rated.reduce((t, b) => t + b.rating, 0) / rated.length : null,
    best: [...rated].sort((a, b) => b.rating - a.rating || b.finishedAt - a.finishedAt).slice(0, 3),
  };
}

/** Avance ou retard, en livres, sur l'objectif de l'année en cours. */
export function goalPace(goal, count, now = new Date()) {
  const start = new Date(now.getFullYear(), 0, 1);
  const end = new Date(now.getFullYear() + 1, 0, 1);
  const expected = goal * ((now - start) / (end - start));
  return Math.trunc(count - expected);
}

// ---------- Rappels ----------

const pad = (n) => String(n).padStart(2, '0');
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export function reminder({ time, days }, now = new Date()) {
  const [h, m] = time.split(':').map(Number);
  const at = new Date(now); at.setHours(h, m, 0, 0);
  for (let i = 0; i < 8 && (at <= now || !days.includes(at.getDay())); i += 1) at.setDate(at.getDate() + 1);
  const end = new Date(at.getTime() + 30 * 60000);
  const f = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const rule = `RRULE:FREQ=WEEKLY;BYDAY=${[...days].sort().map((d) => DAYS[d]).join(',')}`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lecture//FR', 'BEGIN:VEVENT',
    `UID:rappel-${at.getTime()}@lecture`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${f(at)}`, `DTEND:${f(end)}`, rule, 'SUMMARY:Moment lecture',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Moment lecture', 'TRIGGER:PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const google = `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: 'Moment lecture', dates: `${f(at)}/${f(end)}`, recur: rule, ctz: tz })}`;
  return { ics, google };
}

// ---------- Fiches et sauvegarde ----------

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, max = 100000) => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};
const date = (v) => num(v, 1e14);

// Une couverture est une adresse https, ou la référence d'une image gardée à part (js/photo.js).
export const isPhoto = (v) => typeof v === 'string' && /^photo:[\w-]{1,60}$/.test(v);
export const validPhoto = (v) => typeof v === 'string' && v.length < 400000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);

// ---------- Prêts : `loan` sur la fiche, { to, at, remind }, tant que le livre papier est chez quelqu'un ----------

function cleanLoan(r, now) {
  const to = str(r?.to, 60).replace(/\s+/g, ' ');
  return to ? { to, at: date(r.at) || now, remind: date(r.remind) } : null;
}
export const lendable = (b) => copiesOf(b).papier === true;
/** Prêté, et rien d'autre à lire en attendant. */
export const away = (b) => !!b.loan && !copiesOf(b).epub;
/** Le même jour `months` mois plus tard (le 31 janvier donne fin février), à 10 h. */
export function inMonths(months, now = Date.now()) {
  const d = new Date(now); const day = d.getDate();
  d.setHours(10, 0, 0, 0); d.setDate(1); d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}
/** Les prêts par personne, le plus ancien d'abord : [{ name, books }]. */
export function loansBy(books) {
  const all = new Map();
  for (const b of books.filter((x) => x.loan).sort((x, y) => x.loan.at - y.loan.at || bySeries(x, y))) {
    const k = norm(b.loan.to) || b.loan.to; if (!all.has(k)) all.set(k, { name: b.loan.to, books: [] });
    all.get(k).books.push(b);
  }
  return [...all.values()];
}
/** « 3 jours », « 5 semaines », « 2 mois » : combien de temps entre deux dates, ou '' le jour même. */
export function span(from, to) {
  const d = Math.round((new Date(to).setHours(12) - new Date(from).setHours(12)) / DAY);
  if (d < 1) return '';
  if (d < 14) return `${d} jour${d > 1 ? 's' : ''}`;
  if (d < 59) return `${Math.floor(d / 7)} semaines`;
  const months = Math.round(d / 30.44); const years = Math.floor(months / 12);
  return months < 24 ? `${months} mois` : `${years} ans`;
}
/** Les notifications que l'appli Android montrera, voir Notices.java. Celles déjà passées restent dans la liste : les retirer les effacerait du téléphone. */
export const loanNotices = (books) => books.filter((b) => b.loan?.remind).map((b) => {
  const time = span(b.loan.at, b.loan.remind);
  return { id: b.id, at: b.loan.remind, title: `${label(b)} est chez ${b.loan.to}`, text: `${time ? `Prêté depuis ${time}. ` : ''}Pense à le récupérer.`, link: `livre/${b.id}`, cover: b.cover,
    actions: [{ act: 'rendu', text: 'Rendu' }, { act: 'plus', text: 'Dans 1 mois', days: 30 }] };
});
/** Reprend les boutons touchés dans ces notifications. */
export function applyNotices(books, acts) {
  let changed = false;
  for (const x of Array.isArray(acts) ? acts : []) {
    const b = x?.group === 'pret' && books.find((o) => o.id === x.id && o.loan); if (!b) continue;
    if (x.act === 'rendu') delete b.loan; else if (x.act === 'plus' && date(x.next)) b.loan = { ...b.loan, remind: x.next }; else continue;
    changed = true;
  }
  return changed;
}

/** Remet une fiche d'où qu'elle vienne (formulaire, catalogue, fichier importé) dans la forme attendue. */
export function cleanBook(raw, now = Date.now()) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const authors = (Array.isArray(r.authors) ? r.authors : String(r.authors ?? '').split(',')).map((a) => str(a, 120)).filter(Boolean).slice(0, 6);
  const series = str(r.series, 200);
  const volume = series ? num(r.volume, 9999) : null;
  const copies = copiesOf(r); const loan = copies.papier ? cleanLoan(r.loan, now) : null;
  const isbns = [...new Set((Array.isArray(r.isbns) ? r.isbns : []).map(validIsbn))].filter((i) => i && i !== validIsbn(r.isbn)).slice(0, 6);
  return {
    id: str(r.id, 60).replace(/[^\w-]/g, '') || uid(),
    title: str(r.title, 300) || (series ? label({ series, volume, title: series }) : 'Sans titre'),
    authors, series, volume,
    kind: KINDS[r.kind] ? r.kind : 'roman',
    genres: (Array.isArray(r.genres) ? r.genres : []).filter((g) => GENRES.includes(g)),
    status: STATUSES[r.status] ? r.status : 'alire',
    pages: num(r.pages, 20000) || null,
    page: num(r.page, 20000) || 0,
    pct: clamp(num(r.pct, 100) || 0, 0, 100),
    unit: r.unit === 'pct' ? 'pct' : 'pages',
    rating: clamp(Math.round(num(r.rating, 5) || 0), 0, 5),
    review: str(r.review, 5000),
    ...withCopies(copies),
    isbn: validIsbn(r.isbn) || '',
    cover: isPhoto(r.cover) || /^https:\/\//i.test(str(r.cover, 1000)) ? str(r.cover, 1000) : '',
    addedAt: date(r.addedAt) || now, startedAt: date(r.startedAt), finishedAt: date(r.finishedAt),
    updatedAt: date(r.updatedAt) || now,
    ...(r.readYear === 0 || (Number.isInteger(r.readYear) && r.readYear > 1900 && r.readYear < 3000) ? { readYear: r.readYear } : {}), // voir yearRead
    ...(isbns.length ? { isbns } : {}), // voir hasIsbn
    ...(loan ? { loan } : {}),
    ...(str(r.synopsis, 5000) ? { synopsis: str(r.synopsis, 5000) } : {}), // écrit à la main ; ceux des catalogues restent dans `found`
    ...(str(r.kobo) ? { kobo: str(r.kobo) } : {}), // le livre de la liseuse déjà relié à cette fiche
  };
}
export const uid = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function emptyState() {
  return { version: 1, books: [], days: [], sessions: [], people: [], totals: {}, quiet: {}, alerts: true, dismissed: {}, goals: {}, reminder: { time: '21:00', days: [0, 1, 2, 3, 4, 5, 6] }, lastExport: null, createdAt: Date.now() };
}
export function cleanState(raw) {
  const base = emptyState();
  const r = raw && typeof raw === 'object' ? raw : {};
  const numbers = (o, max) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => num(v, max)).map(([k, v]) => [k, Number(v)]));
  const days = Array.isArray(r.reminder?.days) ? [...new Set(r.reminder.days.filter((d) => Number.isInteger(d) && d >= 0 && d < 7))] : base.reminder.days;
  const seen = new Set();
  return {
    ...base,
    books: (Array.isArray(r.books) ? r.books : []).map((b) => cleanBook(b)).filter((b) => !seen.has(b.id) && seen.add(b.id)),
    days: [...new Set((Array.isArray(r.days) ? r.days : []).filter((d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)))],
    sessions: (Array.isArray(r.sessions) ? r.sessions : []).map(cleanSession).filter(Boolean),
    people: (Array.isArray(r.people) ? r.people : []).map((p) => str(p, 60)).filter(Boolean).slice(0, 12), // à qui j'ai déjà prêté, le dernier d'abord
    alerts: r.alerts !== false, quiet: numbers(r.quiet, 1), // les nouveaux tomes : tous, et les séries dont je ne veux pas être prévenu
    totals: numbers(r.totals, 9999), dismissed: numbers(r.dismissed, 1e14), goals: numbers(r.goals, 5000),
    reminder: { time: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.reminder?.time) ? r.reminder.time : base.reminder.time, days },
    lastExport: date(r.lastExport), createdAt: date(r.createdAt) || base.createdAt,
  };
}
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas une sauvegarde lisible.'); }
  if (!data || !Array.isArray(data.books)) throw new Error('Ce fichier ne contient pas de livres.');
  return cleanState(data);
}
/** Les images jointes à une sauvegarde déjà lue par `readBackup`, limitées à celles de ses livres. */
export function backupPhotos(text, books) {
  const all = JSON.parse(text).photos || {};
  return Object.fromEntries(books.map((b) => b.cover).filter((c) => isPhoto(c) && Object.hasOwn(all, c) && validPhoto(all[c])).map((c) => [c, all[c]]));
}
