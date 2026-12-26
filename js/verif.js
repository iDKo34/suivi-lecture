// Relecture des fiches déjà enregistrées : ce qu'un catalogue corrigerait, à montrer avant d'y toucher.
import { bookKey, label, norm } from './logic.js';

const same = (a, b) => norm(a) === norm(b);
const NOBODY = /^(?:anonimo|anonyme|unknown|inconnu)$/i;

/**
 * Les champs à changer dans la fiche `b` d'après le livre trouvé `f`, ou null. Statut, note, avis, avancée et photo ne bougent jamais.
 * Une série et un tome déjà justes protègent le titre choisi ; un tome que le catalogue ignore est gardé.
 */
export function corrections(b, f) {
  if (!f || f.check === 'livre') return null;
  const p = {};
  const known = f.series && f.volume != null;
  const placed = known && same(b.series, f.series) && b.volume === f.volume;
  if (known && !placed) Object.assign(p, { series: f.series, volume: f.volume });
  else if (f.series && !b.series) p.series = f.series;
  const plain = known && same(f.title, label(f)); // le catalogue ne connaît pas de titre propre au tome
  if (f.title && !placed && !same(f.title, b.title) && !(plain && same(b.title, f.series)) && !(f.series && f.volume == null)) p.title = f.title;
  // Un auteur manquant ou « Anonimo » se complète ; un nom en trop n'est retiré que sur un roman, où il s'agit d'un traducteur.
  const extra = (b.authors || []).some((a) => !f.authors?.some((x) => same(x, a)));
  const kept = f.authors?.some((x) => b.authors?.some((a) => same(x, a)));
  if (f.authors?.length && (!b.authors?.length || b.authors.some((a) => NOBODY.test(a)) || (extra && kept && f.kind === 'roman'))) p.authors = f.authors;
  if (b.kind === 'roman' && f.kind && f.kind !== 'roman') p.kind = f.kind;
  if (f.pages && (!b.pages || Math.abs(f.pages - b.pages) > b.pages * 0.05)) {
    p.pages = f.pages; if (b.status === 'lu') p.page = f.pages;
  }
  if (!b.cover && f.cover) p.cover = f.cover;
  return Object.keys(p).length ? p : null;
}

/** Retire d'une correction la place dans la série qu'un autre livre occupera déjà. */
export function untangle(rows, books) {
  const after = new Map(books.map((b) => [b.id, bookKey({ ...b, ...rows.find((r) => r.id === b.id)?.patch })]));
  return rows.filter((r) => {
    const twin = r.patch.series && [...after].some(([id, k]) => id !== r.id && k === after.get(r.id));
    if (twin) { delete r.patch.series; delete r.patch.volume; delete r.patch.title; }
    return Object.keys(r.patch).length;
  });
}

const place = (b) => (b.series ? (b.volume != null ? label(b) : b.series) : 'aucune');
/** Les changements en clair : [{ what, from, to }]. */
export function changes(b, p, kinds) {
  const next = { ...b, ...p }; const out = [];
  if (p.title) out.push({ what: 'Titre', from: b.title, to: p.title });
  if ('series' in p) out.push({ what: 'Série', from: place(b), to: place(next) });
  if (p.authors) out.push({ what: 'Auteur', from: b.authors.join(', ') || 'aucun', to: p.authors.join(', ') });
  if (p.kind) out.push({ what: 'Type', from: kinds[b.kind], to: kinds[p.kind] });
  if (p.pages) out.push({ what: 'Pages', from: b.pages || 'aucune', to: p.pages });
  if (p.cover) out.push({ what: 'Couverture', from: 'aucune', to: 'trouvée' });
  return out;
}
