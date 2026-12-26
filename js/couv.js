// Choisir une couverture parmi les autres éditions d'un livre : reconnaître ce livre dans les réponses des catalogues.
// Ni affichage ni réseau, testable avec `npm test`.
import { UNIVERSE_WORD, label, norm, parseTitle } from './logic.js';

const SMALL = new Set(['les', 'des', 'une', 'aux', 'est', 'sur', 'par', 'the', 'and', 'tome', 'livre', 'vol', 'volume']);
const words = (s) => norm(s).split(' ').filter((w) => (w.length > 2 || /^\d+$/.test(w)) && !SMALL.has(w));
const BOX = /\b(?:coffret|integrale|trilogie|bundle|box(?:ed)? ?set|prepack|collection complete)\b/;

const plain = (q) => String(q ?? '').replace(/[":()[\]{}^~*?\\/+!&|–—-]/g, ' ').replace(/\s+/g, ' ').trim();
const surname = (b) => plain((b.authors?.[0] || '').split(' ').pop());
/** Les mots qui distinguent ce livre des autres tomes de sa série : « Harry Potter à l'école des sorciers » → ecole, sorciers. */
function ownWords(b) {
  if (b.series && b.volume != null && norm(b.title) === norm(label(b))) return [];
  const all = words(String(b.title ?? '').replace(UNIVERSE_WORD, '')); if (!b.series) return all;
  const series = new Set([...words(b.series), String(b.volume ?? '')]);
  return all.filter((w) => !series.has(w));
}

/** Vrai pour un coffret ou une intégrale : sa couverture n'est pas celle du tome. */
export const isBox = (title) => BOX.test(norm(title));

/** Ce qu'il faut demander aux catalogues : [{ title, author }], du plus précis au plus large. */
export function coverQueries(b) {
  const title = plain(String(b.title ?? '').replace(UNIVERSE_WORD, '')); const author = surname(b); const out = [];
  if (title && ownWords(b).length) out.push({ title, author });
  if (b.series && b.volume != null) out.push({ title: plain(`${b.series} tome ${b.volume}`), author });
  if (!out.length && (title || b.series)) out.push({ title: title || plain(b.series), author });
  return out;
}

/** Vrai si `found` ({ title, volume }) est une édition du livre `b` : même titre propre, sinon même série et même tome. */
export function sameBook(b, found) {
  const text = norm(found.title); const has = new Set(text.split(' '));
  if (BOX.test(text) && !BOX.test(norm(`${b.title} ${b.series}`))) return false;
  const own = ownWords(b);
  if (own.length && own.every((w) => has.has(w))) return true;
  const series = words(b.series);
  if (!series.length || b.volume == null) return !own.length && words(b.title).length > 0 && words(b.title).every((w) => has.has(w));
  if (!series.every((w) => has.has(w))) return false;
  const p = parseTitle(found.title); const volume = found.volume ?? p.volume;
  // Une autre série du même univers porte plus de mots : « Thrawn : L'Ascendance, tome 2 » n'est pas « Thrawn, tome 2 ».
  const name = words(p.volume != null ? p.series.replace(UNIVERSE_WORD, '') : b.series);
  if (volume != null) return volume === b.volume && name.every((w) => series.includes(w));
  return text === `${norm(b.series)} ${b.volume}` || (b.volume === 1 && text === norm(b.series));
}

/** La couverture de Google en 400 points de large au lieu de 128. */
export const sharper = (url) => (/^https:\/\/books\.google\./.test(url) && !/[?&]fife=/.test(url) ? `${url}&fife=w400` : url);
