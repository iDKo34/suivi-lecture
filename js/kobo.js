// Reprise de la progression d'une liseuse Kobo : lecture de sa base, puis rapprochement avec les livres de l'appli.
// Rien n'est jamais écrit sur la liseuse. Les règles sont testables avec `npm test`.
import { norm, label, parseTitle, progress, withStatus, validIsbn, clamp, copiesOf, addCopies, withCopies, hasIsbn } from './logic.js';

/** Colonnes utiles de la table `content` ; certaines manquent selon la version de la liseuse. */
export const COLUMNS = ['ContentID', 'Title', 'Attribution', 'Series', 'SeriesNumber', 'ISBN', 'ReadStatus', '___PercentRead',
  'DateLastRead', 'LastTimeStartedReading', 'LastTimeFinishedReading'];

const DAY = 86400000;
const text = (v) => (v == null ? '' : String(v).trim());

/** « 2026-01-15T14:30:00Z » ou « 2026-01-15 14:30:00.000 » : la Kobo compte en temps universel. */
export function koboDate(raw) {
  let s = text(raw).replace(' ', 'T');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(s)) return null;
  if (!/(Z|[+-]\d\d:?\d\d)$/i.test(s)) s += 'Z';
  const t = Date.parse(s);
  return t > Date.UTC(2010, 0, 1) ? t : null; // une liseuse à l'heure perdue écrit 1970
}

/** « Herbert, Frank » → ['Frank Herbert'] ; « Goscinny & Uderzo » → deux auteurs. */
export function koboAuthors(raw) {
  return text(raw).split(/\s*[&;]\s*|\s+et\s+/).flatMap((part) => {
    const bits = part.split(/\s*,\s*/).filter(Boolean);
    return bits.length === 2 && !bits[0].includes(' ') ? [`${bits[1]} ${bits[0]}`] : bits;
  }).filter(Boolean);
}

/** Les lignes de la base remises en forme ; `reading` ou `lu`, et '' pour un livre jamais ouvert. */
export function koboBooks(rows) {
  return rows.map((r) => {
    const raw = text(r.Title).replace(/_/g, ' ') || decodeName(r.ContentID);
    const named = parseTitle(raw);
    const n = text(r.SeriesNumber).match(/\d+(?:[.,]\d+)?/);
    const series = text(r.Series) || named.series;
    const status = Number(r.ReadStatus);
    return {
      id: text(r.ContentID), raw, title: named.title, series,
      volume: series ? (n && text(r.Series) ? Number(n[0].replace(',', '.')) : named.volume) : null,
      authors: koboAuthors(r.Attribution), isbn: validIsbn(r.ISBN) || '',
      status: status === 2 ? 'lu' : status > 0 ? 'encours' : '',
      pct: clamp(Math.round(Number(r.___PercentRead) || 0), 0, 100),
      readAt: koboDate(r.DateLastRead), startedAt: koboDate(r.LastTimeStartedReading), finishedAt: koboDate(r.LastTimeFinishedReading),
    };
  }).filter((k) => k.id);
}
function decodeName(id) {
  const name = text(id).split('/').pop().replace(/(\.kepub)?\.\w+$/, '').replace(/_/g, ' ');
  try { return decodeURIComponent(name); } catch { return name; }
}

// ---------- Rapprochement ----------

const surname = (a) => norm(a).split(' ').pop();
/** Vrai, faux, ou null si l'un des deux n'a pas d'auteur. */
function sameAuthor(k, b) {
  if (!k.authors.length || !b.authors.length) return null;
  const words = new Set(k.authors.flatMap((a) => norm(a).split(' ')));
  return b.authors.some((a) => words.has(surname(a)));
}
const bare = (s) => norm(s).replace(/^(le|la|les|l|un|une|the|a) /, '');
const within = (long, short) => short.length > 3 && ` ${long} `.includes(` ${short} `);

/** 4 : déjà reliés ; 3 : même ISBN ; 2 : même tome ou même titre ; 1 : à confirmer ; 0 : autre livre. */
export function likeness(k, b) {
  if (b.kobo) return b.kobo === k.id ? 4 : 0;
  if (hasIsbn(b, k.isbn)) return 3;
  const author = sameAuthor(k, b);
  if (author === false) return 0;
  if (k.volume != null && b.volume != null && k.volume !== b.volume) return 0;
  if (k.volume != null && k.volume === b.volume && bare(k.series) === bare(b.series)) return 2;
  const names = [k.raw, k.title].map(bare);
  const mine = [b.title, label(b), `${b.series} ${b.title}`].map(bare);
  if (names.some((n) => n && mine.includes(n))) return 2;
  // « Fondation - Isaac Asimov » ou un sous-titre en plus : proposé, jamais coché d'office.
  return author && (within(names[0], mine[0]) || within(mine[0], bare(k.title))) ? 1 : 0;
}

/** La fiche `b` avec la progression de `k`, ou `b` lui-même si elle ne bouge pas. */
function reading(b, k, now = Date.now()) {
  const at = Math.min(now, k.readAt || now);
  if (k.status === 'lu') {
    if (b.status === 'lu') return b;
    const end = Math.min(now, k.finishedAt || at);
    const next = withStatus({ ...b, finishedAt: end, startedAt: b.startedAt || Math.min(end, k.startedAt || end) }, 'lu', now);
    return { ...next, kobo: k.id };
  }
  if (b.status === 'encours' && progress(b) === k.pct) return b;
  // Un livre fini dans l'appli l'est vraiment, même si la Kobo s'est arrêtée avant les annexes.
  if (b.status === 'lu' && !(b.finishedAt && k.readAt > b.finishedAt + DAY)) return b;
  const open = b.status === 'encours' ? b : { ...withStatus(b, 'encours', now), startedAt: Math.min(at, k.startedAt || at) };
  return {
    ...open, kobo: k.id, updatedAt: b.status === 'encours' ? Math.max(b.updatedAt, at) : at,
    ...(open.unit === 'pages' && open.pages ? { page: Math.round((open.pages * k.pct) / 100) } : { unit: 'pct', pct: k.pct }),
  };
}
export const moves = (b, k) => reading(b, k) !== b;
/** Un livre ouvert sur la Kobo est un epub que l'on a, même si la fiche ne connaît que le papier. */
export const lacksEpub = (b) => copiesOf(b).epub !== true;
/** Ce que devient la fiche `b` avec le livre `k` de la liseuse, ou `b` lui-même s'il n'y a rien à changer. */
export function advance(b, k, now = Date.now()) {
  const next = reading(b, k, now);
  return lacksEpub(b) ? { ...next, ...withCopies(addCopies(b, { epub: true })), kobo: k.id } : next;
}
/** La Kobo ferait reculer la fiche : possible, mais jamais coché d'office. */
export const goesBack = (b, k) => moves(b, k) && k.status !== 'lu' && (['lu', 'abandonne'].includes(b.status) || (b.status === 'encours' && k.pct < progress(b)));

/** Prépare une ligne : le livre visé (`target`, ou null pour un nouveau) et si elle est cochée. */
export function aim(k, b, sure = true, now = Date.now()) {
  // Un livre lu il y a longtemps n'entre pas dans l'appli sans qu'on le demande.
  if (!b) return { k, target: null, sure, on: k.status === 'encours' && k.pct > 0 };
  return { k, target: b.id, sure, on: sure && !goesBack(b, k) && advance(b, k, now) !== b };
}

/** `rows` : ce qui peut changer, lecture la plus récente d'abord. `same` : déjà à jour. `closed` : jamais ouverts. */
export function plan(list, books, now = Date.now()) {
  const opened = list.filter((k) => k.status).sort((x, y) => (y.readAt || 0) - (x.readAt || 0));
  const pairs = opened.flatMap((k) => {
    const all = books.map((b) => ({ k, b, n: likeness(k, b) })).filter((p) => p.n);
    const best = Math.max(0, ...all.map((p) => p.n)); const top = all.filter((p) => p.n === best);
    return top.length === 1 ? top : top.slice(0, 1).map((p) => ({ ...p, n: 1 })); // deux fiches possibles : à confirmer
  }).sort((x, y) => y.n - x.n);
  const found = new Map(); const taken = new Set();
  for (const { k, b, n } of pairs) if (!found.has(k) && !taken.has(b.id)) { found.set(k, { b, n }); taken.add(b.id); }
  const rows = []; let same = 0;
  for (const k of opened) {
    const f = found.get(k);
    if (f && f.n > 1 && advance(f.b, k, now) === f.b) same += 1; else rows.push(aim(k, f?.b, !f || f.n > 1, now));
  }
  return { rows, same, closed: list.length - opened.length };
}

/** La fiche d'un livre de la Kobo absent de l'appli. */
export const fresh = (k) => ({
  title: k.title, series: k.series, volume: k.volume, authors: k.authors, isbn: k.isbn, kind: 'roman',
  format: 'epub', owned: true, unit: 'pct', pct: k.pct, status: k.status, kobo: k.id, finishedAt: k.status === 'lu' ? k.finishedAt || k.readAt : null,
});

// ---------- Lecture du fichier KoboReader.sqlite ----------

function loadSql() {
  if (window.initSqlJs) return Promise.resolve();
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'vendor/sql-wasm.js'; s.onload = ok; s.onerror = () => { s.remove(); ko(new Error('Le lecteur de fichier n’a pas pu être chargé. Réessaie avec du réseau.')); };
    document.head.append(s);
  });
}
/** Les livres d'une base, colonnes absentes ignorées. `Database` vient de sql.js. */
export function readRows(Database, bytes) {
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Ce n’est pas le fichier de la Kobo. Choisis KoboReader.sqlite.');
  // Le mode « journal à part » demande un second fichier ; en mémoire, on relit la base comme une base simple.
  if (bytes[18] === 2) { bytes[18] = 1; bytes[19] = 1; }
  let db;
  try {
    db = new Database(bytes);
    const have = db.exec('PRAGMA table_info(content)')[0]?.values.map((c) => c[1]) || [];
    if (!have.includes('ReadStatus')) throw new Error('table');
    const cols = COLUMNS.filter((c) => have.includes(c));
    const res = db.exec(`SELECT ${cols.join(', ')} FROM content WHERE ${BOOKS}`)[0];
    return (res?.values || []).map((v) => Object.fromEntries(cols.map((c, i) => [c, v[i]])));
  } catch { throw new Error('Ce fichier de Kobo n’est pas lisible. Débranche la liseuse proprement, puis réessaie.'); } finally { db?.close(); }
}
/** Un livre, pas ses chapitres ; les extraits et conseils de la boutique, jamais ouverts, sont laissés. Même règle dans Kobo.java. */
export const BOOKS = "ContentType = 6 AND BookID IS NULL AND (ReadStatus > 0 OR ContentID LIKE 'file:%')";

export async function readFile(file) {
  await loadSql();
  const { Database } = await window.initSqlJs({ locateFile: (f) => `vendor/${f}` });
  return readRows(Database, new Uint8Array(await file.arrayBuffer()));
}
