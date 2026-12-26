// Profil lecteur et statistiques, sans affichage ni réseau.
import { KINDS, clamp, dayKey, nextInSeries, norm, seriesMap } from './logic.js';

const DAY = 86400000;

/** Un profil par genre ; des noms qui valent pour tout le monde. */
export const PROFILES = {
  'Science-fiction': 'Pilote du futur', Policier: 'Détective', Fantasy: 'Cartographe', Horreur: 'Adepte du frisson',
  Aventure: 'Pirate', Historique: 'Archéologue', Romance: 'Cœur tendre', Humour: 'Pince-sans-rire',
  'Super-héros': 'Acolyte', Contemporain: 'Témoin', Classique: 'Bibliothécaire', Essai: 'Philosophe',
};
/** Quand aucun livre lu n'a de genre, le type suffit à un premier profil. */
const BY_KIND = { roman: 'Rat de bibliothèque', bd: 'Bédéphile', manga: 'Mangaphile', comic: 'Fan de comics' };
export const ENOUGH = 5; // livres lus à partir desquels le profil n'est plus un aperçu

export const readBooks = (books, year = null) => books.filter((b) => b.status === 'lu'
  && (year == null || (b.finishedAt && new Date(b.finishedAt).getFullYear() === year)));
const sum = (list, f) => list.reduce((t, b) => t + f(b), 0);
export const averageNote = (books) => { const rated = books.filter((b) => b.rating); return rated.length ? sum(rated, (b) => b.rating) / rated.length : null; };

function group(books, keys) {
  const map = new Map();
  for (const b of books) for (const [key, name] of keys(b)) {
    if (!map.has(key)) map.set(key, { name, books: [], weight: 0 });
    const g = map.get(key); g.books.push(b); g.weight += 1 / keys(b).length;
  }
  return [...map.values()].map((g) => ({
    ...g, n: g.books.length, note: averageNote(g.books), rated: g.books.filter((b) => b.rating).length,
    kinds: Object.keys(KINDS).map((kind) => ({ kind, n: g.books.filter((b) => b.kind === kind).length })).filter((k) => k.n),
  })).sort((a, b) => b.n - a.n || b.weight - a.weight || (b.note || 0) - (a.note || 0) || a.name.localeCompare(b.name, 'fr'));
}
export const byGenre = (books) => group(books, (b) => b.genres.map((g) => [g, g]));
/** Le premier auteur porte le livre : scénariste et dessinateur d'une même BD feraient deux lignes identiques. */
export const byAuthor = (books) => group(books, (b) => (b.authors[0] ? [[norm(b.authors[0]) || b.authors[0], b.authors[0]]] : []));
export const byKind = (books) => group(books, (b) => [[b.kind, b.kind]]);

/** Un seul livre par série, pour varier les couvertures. */
const firstOfSeries = (b, i, list) => !b.series || list.findIndex((o) => norm(o.series) === norm(b.series)) === i;
/** Le profil se lit sur tous les livres lus, datés ou non. Renvoie null tant qu'aucun livre n'est lu. */
export function portrait(books) {
  const read = readBooks(books);
  if (!read.length) return null;
  const genres = byGenre(read); const [kind] = byKind(read); const [top] = genres;
  const inTop = top ? top.books : kind.books;
  const faces = [...inTop].sort((a, b) => b.rating - a.rating || (b.finishedAt || 0) - (a.finishedAt || 0));
  const paged = read.filter((b) => b.pages); const pages = paged.length ? Math.round(sum(paged, (b) => b.pages) / paged.length) : null;
  const inSeries = read.filter((b) => b.series).length; const note = averageNote(read);
  const best = genres.filter((g) => g.rated > 1).sort((a, b) => b.note - a.note)[0];
  return {
    count: read.length, early: read.length < ENOUGH, genre: top?.name || null, inGenre: top?.n || 0,
    name: top ? PROFILES[top.name] : BY_KIND[kind.name], kind: kind.name, inKind: kind.n,
    faces: [...faces.filter(firstOfSeries), ...read.filter((b) => !faces.includes(b)).filter(firstOfSeries), ...faces].filter((b, i, all) => all.indexOf(b) === i).slice(0, 3),
    others: genres.slice(1, 3).map((g) => ({ name: PROFILES[g.name], genre: g.name, n: g.n, book: g.books.find((b) => b.cover) || g.books[0] })),
    // Chaque habitude est une place entre deux pôles, de 0 à 100.
    habits: [
      { left: 'Livres seuls', right: 'Séries', at: Math.round((100 * inSeries) / read.length), type: 'series', value: inSeries },
      pages && { left: 'Formats courts', right: 'Pavés', at: clamp(Math.round(pages / 6), 0, 100), type: 'pages', value: pages },
      note && { left: 'Note sévère', right: 'Note généreuse', at: Math.round(((note - 1) / 4) * 100), type: 'note', value: note },
    ].filter(Boolean),
    // Le genre le mieux noté, quand ce n'est pas le plus lu.
    surprise: top && best && best.name !== top.name && top.rated > 1 && best.note - top.note >= 0.3 ? { best: best.name, note: best.note, top: top.name, topNote: top.note } : null,
    noGenre: read.filter((b) => !b.genres.length),
  };
}

/** L'auteur le mieux noté, à partir de deux livres notés. */
export const favourite = (books) => byAuthor(books).filter((a) => a.rated > 1 && a.note >= 3.5).sort((a, b) => b.note - a.note || b.n - a.n)[0] || null;

// ---------- Rythme ----------

/** Durée de lecture en jours, ou null. Un livre marqué « lu » d'un coup a deux dates identiques : il ne compte pas. */
export const readingDays = (b) => (b.startedAt && b.finishedAt > b.startedAt ? Math.max(1, Math.round((b.finishedAt - b.startedAt) / DAY)) : null);

/** Pages lues par jour entre deux dates, ou null si la période connue est trop courte pour vouloir dire quelque chose. */
export function pagesPerDay(books, from, to) {
  const done = books.filter((b) => b.status === 'lu' && b.pages && b.finishedAt >= from && b.finishedAt <= to);
  if (!done.length) return null;
  const first = Math.max(from, Math.min(...done.map((b) => Math.min(b.startedAt || b.finishedAt, b.finishedAt))));
  const days = (to - first) / DAY;
  return days < 14 ? null : sum(done, (b) => b.pages) / days;
}

export function rhythm(books, year, now = Date.now()) {
  const done = readBooks(books, year); const from = new Date(year, 0, 1).getTime();
  const months = Array.from({ length: 12 }, (_, i) => { const list = done.filter((b) => new Date(b.finishedAt).getMonth() === i); return { books: list, pages: sum(list, (b) => b.pages || 0) }; });
  const timed = done.filter(readingDays); const speed = (b) => b.pages / readingDays(b);
  return {
    count: done.length, pages: sum(done, (b) => b.pages || 0), months,
    perDay: pagesPerDay(books, from, Math.min(now, new Date(year + 1, 0, 1).getTime() - 1)),
    durations: Object.keys(KINDS).map((kind) => { const l = timed.filter((b) => b.kind === kind); return { kind, days: l.length ? Math.max(1, Math.round(sum(l, readingDays) / l.length)) : null }; }).filter((d) => d.days),
    biggest: done.filter((b) => b.pages).sort((a, b) => b.pages - a.pages)[0] || null,
    fastest: timed.filter((b) => b.pages).sort((a, b) => speed(b) - speed(a)).map((book) => ({ book, speed: Math.round(speed(book)) }))[0] || null,
  };
}

/** Les jours de lecture : ceux notés dans l'appli, et ceux où un livre a été fini. */
export function readingCalendar(days, books) {
  const ends = new Set(books.filter((b) => b.status === 'lu' && b.finishedAt).map((b) => dayKey(b.finishedAt)));
  return { ends, all: new Set([...days, ...ends]) };
}
/** Jours d'affilée jusqu'à aujourd'hui, ou jusqu'à hier si rien n'est encore noté aujourd'hui. */
export function streak(all, now = Date.now()) {
  const d = new Date(now); d.setHours(12, 0, 0, 0);
  if (!all.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (all.has(dayKey(d))) { n += 1; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- Pile et séries ----------

export function pile(books, now = Date.now()) {
  const list = books.filter((b) => b.status === 'alire').sort((a, b) => a.addedAt - b.addedAt);
  const pages = sum(list, (b) => b.pages || 0); const perDay = pagesPerDay(books, now - 365 * DAY, now);
  return {
    list, pages, unknown: list.filter((b) => !b.pages).length, toBuy: list.filter((b) => !b.owned).length,
    days: perDay && pages ? Math.max(1, Math.ceil(pages / perDay)) : null,
    oldest: list[0] && now - list[0].addedAt >= 14 * DAY ? list[0] : null,
  };
}

/** Les séries commencées, la plus récente d'abord. `total` est null quand le nombre de tomes n'est pas sûr. */
export function seriesProgress(books, totals = {}, lists = {}) {
  const open = []; let finished = 0;
  for (const s of seriesMap(books).values()) {
    const read = s.books.filter((b) => b.status === 'lu'); const current = s.books.find((b) => b.status === 'encours');
    if (!read.length && !current) continue;
    const next = nextInSeries(s, totals, lists); const list = lists[s.key];
    const total = totals[s.key] || (list?.closed ? list.tomes.length : null);
    if (!current && !next) { if (!s.books.some((b) => b.status === 'abandonne')) finished += 1; continue; }
    const last = current || read[read.length - 1]; const done = new Set(read.map((b) => b.volume)).size;
    open.push({ key: s.key, name: s.name, book: last, done, total: total >= done ? total : null, current, next, at: Math.max(...s.books.map((b) => (b.status === 'encours' ? b.updatedAt : b.finishedAt || 0))) });
  }
  return { open: open.sort((a, b) => b.at - a.at), finished };
}
