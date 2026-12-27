// Les nouveaux tomes des séries suivies. L'appli Android les cherche (Releases.java) ; ici, quelles séries suivre et quoi montrer. Sans affichage ni réseau.
import { norm, seriesMap } from './logic.js';

const DAY = 86400000;
/** « 2027-02-03 » : ce jour-là à minuit, heure du téléphone. */
const dayOf = (iso) => new Date(`${iso}T00:00`).getTime();
const mine = (b) => b.owned || b.status === 'lu' || b.status === 'encours';

/**
 * Les séries dont un nouveau tome m'intéresse : j'en ai au moins un, je ne l'ai pas abandonnée et elle n'est pas terminée.
 * `about(livre)` : { over, names } d'après la liste intégrée. Un tome seulement à acheter ne compte pas : sa sortie reste à annoncer.
 */
export function watched({ books, totals = {}, quiet = {} }, lists = {}, about = () => ({})) {
  const out = [];
  for (const s of seriesMap(books).values()) {
    const got = s.books.filter(mine); if (!got.length || quiet[s.key]) continue;
    const after = Math.floor(got.at(-1).volume); const total = totals[s.key];
    if (s.books.some((b) => b.status === 'abandonne' && b.volume >= got.at(-1).volume) || (total && after >= total)) continue;
    const { over, names = [] } = about(got[0]); if (over) continue;
    const known = Math.max(0, ...(lists[s.key]?.tomes || []).map((t) => t.volume));
    out.push({ key: s.key, names: [s.name, ...names.filter((n) => norm(n) !== s.key)], people: [...new Set(got.flatMap((b) => b.authors))].join(' '), after, known });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/** Les tomes annoncés ou sortis depuis un mois que je n'ai pas : [{ key, series, volume, date, out, book }], le premier à sortir d'abord. */
export function fresh(found, books, now = Date.now()) {
  const all = seriesMap(books); const today = new Date(now).setHours(0, 0, 0, 0);
  return Object.entries(found || {}).flatMap(([key, list]) => {
    const s = all.get(key); if (!s) return [];
    const last = Math.max(0, ...s.books.filter(mine).map((b) => b.volume));
    return list.filter((t) => t.volume > last && (!t.date || dayOf(t.date) > today - 31 * DAY))
      .map((t) => ({ key, series: s.name, volume: t.volume, date: t.date, out: !t.date || dayOf(t.date) <= today, near: s.books.at(-1), book: s.books.find((b) => b.volume === t.volume) || null }));
  }).sort((a, b) => (a.date || '0').localeCompare(b.date || '0') || a.series.localeCompare(b.series) || a.volume - b.volume);
}

/** « Sort le 3 février », « Sort demain », « Sorti le 1er décembre 2026 » : l'année seulement si ce n'est pas celle-ci. */
export function says({ date, out }, now = Date.now()) {
  if (!date) return 'Vient de sortir';
  const d = new Date(dayOf(date)); const days = Math.round((d - new Date(now).setHours(0, 0, 0, 0)) / DAY);
  if (days === 0) return 'Sort aujourd’hui';
  if (days === 1) return 'Sort demain';
  const year = d.getFullYear() !== new Date(now).getFullYear() && Math.abs(days) > 180 ? ` ${d.getFullYear()}` : '';
  return `${out ? 'Sorti' : 'Sort'} le ${d.getDate() === 1 ? '1er' : d.getDate()} ${d.toLocaleDateString('fr-FR', { month: 'long' })}${year}`;
}
