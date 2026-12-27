// Le résumé d'un livre : nettoyer et choisir parmi ce que renvoient les catalogues. Ni affichage ni réseau, testable avec `npm test`.
import { label, norm } from './logic.js';
import { sameBook } from './couv.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', laquo: '«', raquo: '»', hellip: '…', rsquo: '’', lsquo: '‘', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç', ndash: '–', mdash: '—' };
const decode = (s) => s.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(\w+));/gi, (all, d, x, n) => (d || x ? String.fromCodePoint(d ? Number(d) : parseInt(x, 16)) : NAMED[n] ?? all));
export const MAX = 3000;

/** Un texte simple en paragraphes, sans balises ni espaces en trop ; coupé à la fin d'une phrase s'il est très long. */
export function cleanText(raw) {
  const s = decode(String(raw ?? '').replace(/<\/p>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ''))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  if (s.length <= MAX) return s;
  const cut = s.slice(0, MAX); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > MAX / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

const FR = new Set(['le', 'la', 'les', 'des', 'du', 'un', 'une', 'et', 'est', 'dans', 'pour', 'qui', 'que', 'sur', 'au', 'aux', 'son', 'sa', 'ses', 'avec', 'mais', 'il', 'elle', 'pas', 'plus', 'par', 'ce', 'cette']);
const OTHER = new Set(['the', 'and', 'of', 'to', 'is', 'his', 'her', 'with', 'in', 'el', 'los', 'las', 'del', 'con', 'y', 'der', 'die', 'das', 'und', 'il', 'di', 'che', 'della']);
/** Vrai pour un texte écrit en français : la langue annoncée par un catalogue est celle du livre, pas toujours celle du résumé. */
export function isFrench(text) {
  const words = norm(text).split(' '); const count = (set) => words.filter((w) => set.has(w)).length;
  const fr = count(FR);
  return fr >= words.length * 0.12 && fr > count(OTHER) * 2;
}

/**
 * Le meilleur résumé pour `b`, ou null. `list` : [{ title, volume, text, source, exact }] ; `exact` : la notice porte l'ISBN du livre.
 * À défaut, celui du tome 1 présente au moins la série : `volume` vaut alors 1.
 */
export function pickSynopsis(b, list) {
  const good = list.map((o) => ({ ...o, text: cleanText(o.text) })).filter((o) => o.text.length >= 60 && isFrench(o.text));
  // Google nomme souvent chaque tome d'un manga ou d'une BD comme la série : sans numéro, impossible de savoir duquel il parle.
  const vague = (o) => !o.exact && b.series && b.kind !== 'roman' && o.volume == null && norm(o.title) === norm(b.series);
  const best = (l) => l.sort((x, y) => !!y.exact - !!x.exact || Math.min(y.text.length, 600) - Math.min(x.text.length, 600))[0];
  const own = best(good.filter((o) => o.exact || (!vague(o) && sameBook(b, o))));
  if (own) return { text: own.text, source: own.source };
  if (!b.series || !(b.volume > 1)) return null;
  const one = { ...b, volume: 1 }; one.title = label(one);
  const first = best(good.filter((o) => !vague(o) && sameBook(one, o)));
  return first ? { text: first.text, source: first.source, volume: 1 } : null;
}
