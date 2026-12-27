// Catalogue de la Bibliothèque nationale : le seul à connaître presque tous les livres français par leur ISBN, avec leur tome.
// Lecture de ses notices (UNIMARC) sans affichage ni réseau, testable avec `npm test`.
import { ROMAN, guessKind, norm } from './logic.js';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
const text = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, x, n) => (d || x ? String.fromCodePoint(d ? Number(d) : parseInt(x, 16)) : ENTITIES[n] ?? all))
  .replace(/[\u0080-\u009f]/g, '').replace(/\s+/g, ' ').trim(); // la BnF entoure les articles de caractères invisibles

/** Les notices d'une réponse : { ark, fields: [{ tag, subs: [[code, valeur]] }] }. */
export function readRecords(xml) {
  return [...String(xml).matchAll(/<mxc:record\b([^>]*)>([\s\S]*?)<\/mxc:record>/g)].map(([, head, body]) => ({
    ark: head.match(/id="(ark:[^"]+)"/)?.[1] || '',
    fields: [...body.matchAll(/<mxc:datafield\b[^>]*?tag="(\d+)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g)].map(([, tag, inner]) => ({
      tag, subs: [...inner.matchAll(/<mxc:subfield\b[^>]*?code="(\w)"[^>]*>([\s\S]*?)<\/mxc:subfield>/g)].map(([, code, v]) => [code, text(v)]),
    })),
  }));
}

/** 9782070368228 → 207036822X : les notices d'avant 2007 ne portent que l'ancien numéro. */
export function isbn10(isbn) {
  if (!/^978\d{10}$/.test(isbn)) return '';
  const core = isbn.slice(3, 12);
  const r = (11 - ([...core].reduce((t, c, i) => t + c * (10 - i), 0) % 11)) % 11;
  return core + (r === 10 ? 'X' : r);
}
export function isbn13(isbn) {
  if (!/^\d{9}[\dX]$/.test(isbn)) return isbn;
  const core = `978${isbn.slice(0, 9)}`;
  return core + ((10 - ([...core].reduce((t, c, i) => t + c * (i % 2 ? 3 : 1), 0) % 10)) % 10);
}

/** « Tome 3 », « [1] », « livre II » → un numéro ; « 1-3 » (coffret) → null. */
function tome(raw) {
  const s = String(raw ?? ''); const n = s.match(/\d+/g);
  if (n) return n.length === 1 && Number(n[0]) < 1000 ? Number(n[0]) : null;
  return ROMAN[s.match(/\b[IVX]+\b/)?.[0]] || null;
}

export function bookOf({ ark, fields }) {
  const all = (tag) => fields.filter((f) => f.tag === tag);
  const sub = (f, code) => f?.subs.find(([c]) => c === code)?.[1] || '';
  const [name] = all('200'); if (!sub(name, 'a')) return null;
  const parent = all('461').find((f) => sub(f, 't')); const part = sub(name, 'h');
  // Seul le lien vers l'ensemble (461) désigne la série : « Folio, 822 » ou « Star Wars, 87 » sont des collections d'éditeur.
  const series = (sub(parent, 't') || (part ? sub(name, 'a') : '')).replace(/[\s.,:;]+$/, '');
  const own = norm(sub(name, 'a')) === norm(series) ? sub(name, 'i') : sub(name, 'a');
  const people = [...all('700'), ...all('701').filter((f) => sub(f, '4') === '070')];
  const publisher = [...all('210'), ...all('214'), ...all('225')].flatMap((f) => [sub(f, 'c'), sub(f, 'a')]).join(' ');
  const drawn = all('608').some((f) => /bandes dessin|manga/i.test(sub(f, 'a')));
  const from = all('101').map((f) => sub(f, 'c')).join(' ');
  const guess = guessKind([], publisher);
  return {
    ark, series, title: own, whole: sub(name, 'a'), extra: sub(name, 'e'),
    volume: series ? tome(sub(parent, 'v')) ?? tome(part) : null,
    authors: people.map((f) => `${sub(f, 'b')} ${sub(f, 'a')}`.trim()).filter(Boolean).slice(0, 3),
    kind: drawn ? (/jpn/.test(from) || guess === 'manga' ? 'manga' : /eng/.test(from) || guess === 'comic' ? 'comic' : 'bd') : guess === 'manga' ? 'manga' : '',
    pages: Number(all('215').map((f) => sub(f, 'a').match(/(\d+)\]?\s*(?:p\b|pages)/)?.[1]).find(Boolean)) || null,
    isbns: all('010').map((f) => isbn13(sub(f, 'a').replace(/[^\dX]/gi, '').toUpperCase())).filter(Boolean),
    summary: all('330').map((f) => sub(f, 'a')).filter(Boolean).join('\n'),
    cover: ark ? `https://catalogue.bnf.fr/couverture?appName=NE&idArk=${ark}&couverture=1` : '',
  };
}
/** Le livre qui porte cet ISBN, de préférence la notice qui connaît sa série, ou null. */
export function pickBnf(xml, isbn) {
  const books = readRecords(xml).map(bookOf).filter((b) => b?.isbns.includes(isbn));
  return books.sort((a, b) => (b.volume != null) - (a.volume != null) || !!b.series - !!a.series)[0] || null;
}
/** L'édition la plus récente d'un tome, ou null. */
export function pickTome(xml, series, volume) {
  const books = readRecords(xml).map(bookOf).filter((b) => b && b.volume === volume && norm(b.series) === norm(series));
  return books.sort((a, b) => Number(b.ark.match(/cb(\d+)/)?.[1]) - Number(a.ark.match(/cb(\d+)/)?.[1]))[0] || null;
}
