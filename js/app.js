import {
  STATUSES, KINDS, GENRES, label, norm, bookKey, progress, withStatus, cleanBook, seriesMap, nextInSeries, tomeItem, missingTomes, absentTomes,
  recommend, moods, discoveryQueries, widgetBooks, applyWidget, applySessions, bookTime, yearTime, duration, about, stats, goalPace, reminder, readBackup, validIsbn, uid, emptyState, isPhoto, backupPhotos, dayKey, markDay, yearRead,
  groupBooks, bySeries, pilesOf, FORMATS, copiesOf, withCopies, addCopies, sameCopies, copiesText, hasIsbn,
  shopping, ownedText, verdict,
  lendable, inMonths, loansBy, loanNotices, applyNotices,
} from './logic.js';
import { PROFILES, ENOUGH, portrait, readBooks, byGenre, byAuthor, byKind, favourite, rhythm, readingCalendar, streak, pile, seriesProgress, reviewYear, undated, yearReview } from './bilan.js';
import { drawWall } from './mur.js';
import { CATALOG } from './catalog.js';
import { state, prefs, found, save, savePrefs, saveFound, replaceState, persist } from './store.js';
import { search, findCovers, byIsbn, byTome, seriesName, discover, details, synopsisOf, seriesOf, tomesOf, builtin, about as aboutSeries } from './api.js';
import { watched, fresh, says } from './sorties.js';
import { corrections, untangle, changes } from './verif.js';
import { isbn10, isbn13 } from './bnf.js';
import { startScan } from './scan.js';
import * as native from './native.js';
import * as version from './version.js';
import * as kobo from './kobo.js';
import { tint, learn, learned, unreadable, hex } from './teinte.js';
import { photoSrc, newPhoto, keepPhoto, prunePhotos, photosOf, restorePhotos, openImage, openCamera, snapshot, cropper } from './photo.js';

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view'); const sheet = $('#sheet'); const toastEl = $('#toast');
const DAY = 86400000;

// ---------- Affichage : tout texte inséré est échappé, sauf un autre `h` ----------
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const put = (v) => (Array.isArray(v) ? v.map(put).join('') : v instanceof Html ? v.s : v == null || v === false ? '' : esc(v));
const h = (parts, ...vals) => new Html(parts.reduce((out, p, i) => out + p + (i < vals.length ? put(vals[i]) : ''), ''));

const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', books: 'M5 4h4v16H5zM9 6h4v14H9zM14 6.5l3.6-1 3.4 14-3.6 1z', plus: 'M12 5v14M5 12h14',
  stats: 'M5 20v-7M12 20V5M19 20v-11', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M14 9v6M16.500 9v6',
  flash: 'M13 3L5 14h6l-1 7 8-11h-6z', bag: 'M6 8h12l1 12H5zM9 8V7a3 3 0 0 1 6 0v1', check: 'M5 12l5 5 9-11', help: 'M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18v.01',
  back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', photo: 'M4 8h3.500l1.500-2.500h6L16.500 8H20v11H4zM15.200 13a3.200 3.200 0 1 1-6.400 0a3.200 3.200 0 1 1 6.400 0',
};
const icon = (n) => h`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const n2 = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const starText = (n) => h`<span class="starline" role="img" aria-label="${n} sur 5">${'★'.repeat(n)}</span>`;
const isoDay = (t) => new Date(t).toLocaleDateString('sv');
const fdate = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

const tintName = (b) => norm(b.series || b.title);
const vars = (t) => Object.entries(t).map(([k, v]) => `--${k}:${v}`).join(';');
/** Attributs qui donnent à un élément les couleurs d'un livre ; `learnTints` les corrige sur place. */
const tinted = (b) => h`style="${vars(tint(b.cover, tintName(b)))}" data-tint="${b.cover || ''}" data-name="${tintName(b)}"`;
/** L'image de remplacement : une couverture dessinée, avec le titre et l'auteur. */
const placeholder = (b) => h`<span class="ph" aria-hidden="true"><b>${label(b)}</b><i>${b.authors?.[0]}</i></span>`;
const img = (src) => h`<img src="${src}" alt="" loading="lazy">`;
const cover = (b, size = '') => h`<div class="cover ${size}" ${tinted(b)}>${placeholder(b)}${photoSrc(b.cover) && img(photoSrc(b.cover))}${b.cover && ['big', 'mid'].includes(size)
  && /covers\.openlibrary\.org.*-M\.jpg$/.test(b.cover) ? img(b.cover.replace(/-M\.jpg$/, '-L.jpg')) : ''}</div>`;
const hasCover = (b) => !!photoSrc(b.cover);
const coverButton = (b, size) => h`<button type="button" class="coverBtn" data-act="cover" aria-label="${hasCover(b) ? 'Changer la couverture' : 'Ajouter une couverture'}">${cover(b, size)}
  <span class="tag ${hasCover(b) ? '' : 'add'}">${icon('photo')}${hasCover(b) ? '' : 'Ajouter'}</span></button>`;
// Une couverture introuvable laisse voir le titre dessiné dessous.
document.addEventListener('error', (e) => { if (e.target.matches?.('.cover img')) e.target.remove(); }, true);
document.addEventListener('load', (e) => { if (e.target.matches?.('.cover img') && e.target.naturalWidth < 10) e.target.remove(); }, true); // image vide d'un catalogue

const chip = (act, value, text, on) => h`<button type="button" class="chip" data-act="${act}" data-v="${value}" aria-pressed="${!!on}">${text}</button>`;
const starPicker = (n) => h`<div class="stars" role="group" aria-label="Note sur 5 étoiles">${[1, 2, 3, 4, 5].map((i) =>
  h`<button type="button" data-act="star" data-v="${i}" class="${i <= n ? 'on' : ''}" aria-pressed="${i === n}" aria-label="${n2(i, 'étoile')}">★</button>`)}</div>`;

/** Un choix par format : possédé, à acheter, ou aucun. */
const copyChips = (act, b) => { const copies = copiesOf(b); return h`<div class="copies">${Object.entries(FORMATS).map(([f, name]) => h`<div role="group" aria-label="${name}"><span>${name}</span>
  <div class="chips">${chip(act, `${f}:1`, 'Possédé', copies[f] === true)}${chip(act, `${f}:0`, 'À acheter', copies[f] === false)}${chip(act, `${f}:`, 'Non', !(f in copies))}</div></div>`)}</div>`; };
/** Les exemplaires après un toucher, ou null s'il n'en resterait aucun. */
function pickCopy(b, v) {
  const [f, on] = v.split(':'); const { [f]: old, ...rest } = copiesOf(b);
  const next = on ? { ...rest, [f]: on === '1' } : rest;
  if (Object.keys(next).length) return copiesOf({ copies: next });
  toast('Garde au moins un format.'); return null;
}

let toastTimer;
function toast(text, undo) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = h`<span>${text}</span>${undo && h`<button type="button">Annuler</button>`}`;
  if (undo) $('button', toastEl).onclick = () => { toastEl.textContent = ''; undo(); };
  toastTimer = setTimeout(() => { toastEl.textContent = ''; }, undo ? 7000 : 3500);
}
/** Donne au widget les livres en cours, avec les couleurs de leur couverture. */
function publishShelf() {
  if (!native.isNative) return;
  followSeries();
  native.setReminder(state.reminder); native.setNotices('pret', loanNotices(state.books));
  native.publish(widgetBooks(state.books).map((w) => {
    const b = get(w.id); const t = tint(b.cover, tintName(b));
    if (isPhoto(b.cover)) native.sharePhoto(b.cover, photoSrc(b.cover));
    const { sec, read } = bookTime(state.sessions, b);
    return { ...w, sec, read, deep: hex(t.deep), light: hex(t.light), on: hex(t.on) };
  }));
}
/** Les nouveaux tomes que l'appli Android a trouvés : { at, error, found }. */
let releases = native.watches ? native.releases() : { found: {} };
/** Lui donne les séries à surveiller ; aucune si les alertes sont coupées. */
function followSeries() {
  if (!native.watches) return;
  native.watchSeries(state.alerts ? watched(state, found.series, aboutSeries) : []);
  releases = native.releases();
}
const newTomes = () => (state.alerts ? fresh(releases.found, state.books) : []);
window.lectureReleases = () => {
  const old = JSON.stringify(releases); releases = native.releases();
  if (old !== JSON.stringify(releases) && ['', 'reglages'].includes(route().name) && !sheet.open) render();
};
function commit() {
  applyNotices(state.books, native.takeNoticeActs()); // un bouton de notification touché pendant que l'appli est ouverte
  if (!save()) toast('Enregistrement impossible : le stockage du téléphone est plein.');
  publishShelf(); backupSoon();
}
/** Reprend ce qui a été fait depuis le widget, avant tout affichage. */
function syncWidget() {
  if (!native.isNative) return false;
  const moved = applyWidget(state.books, native.takePending(), state.days);
  const lent = applyNotices(state.books, native.takeNoticeActs());
  const changed = applySessions(state.sessions, state.books, native.takeSessions(), state.days) || moved || lent;
  if (changed) { save(); backupSoon(); }
  publishShelf();
  return changed;
}

// ---------- Sauvegarde automatique ----------
const backupText = () => JSON.stringify({ ...state, photos: photosOf(state.books) });
let backupTimer;
/** Confie les livres à l'appli Android, qui les envoie en ligne. Une liste vide n'écrase jamais la sauvegarde. */
function backup() {
  clearTimeout(backupTimer); backupTimer = 0;
  if (native.backsUp && state.books.length && native.backupState().on) native.keepBackup(backupText());
}
function backupSoon() { if (native.backsUp) { clearTimeout(backupTimer); backupTimer = setTimeout(backup, 2000); } }
document.addEventListener('visibilitychange', () => { if (document.hidden && backupTimer) backup(); });
/** Vrai si la sauvegarde ne part plus et que Mat doit s'en occuper. Les premiers échecs peuvent venir d'un réseau capricieux. */
const backupStuck = (b) => b.on && b.waiting && !!b.error && Date.now() - b.at > (b.error === 'introuvable' ? 2 : 7) * DAY;

// ---------- Données ----------
const get = (id) => state.books.find((b) => b.id === id);
function update(id, patch) {
  const i = state.books.findIndex((b) => b.id === id);
  if (i < 0) return null;
  state.books[i] = { ...state.books[i], ...patch, updatedAt: Date.now() };
  commit();
  return state.books[i];
}
/** `updatedAt` ne bouge pas : ce n'est pas une lecture. `isbn` : celui d'une autre édition du même livre. */
function setCopies(id, copies, isbn = '') {
  const i = state.books.findIndex((b) => b.id === id); const b = state.books[i];
  state.books[i] = cleanBook({ ...b, ...withCopies(copies), ...(!isbn || hasIsbn(b, isbn) ? {} : b.isbn ? { isbns: [...(b.isbns || []), isbn] } : { isbn }) });
  commit();
}
function setStatus(id, status) {
  const i = state.books.findIndex((b) => b.id === id);
  state.books[i] = withStatus(state.books[i], status);
  commit();
  return state.books[i];
}
function addBook(raw) {
  // Dans une série déjà suivie, garde la même graphie des auteurs : les goûts se comparent par nom.
  const sibling = raw.series && !raw.authors?.some?.((a) => /^[\p{Script=Latin}\p{M}\s.'’-]+$/u.test(a)) && state.books.find((o) => norm(o.series) === norm(raw.series));
  const b = cleanBook({ ...raw, authors: sibling ? sibling.authors : raw.authors, id: uid(), addedAt: Date.now(), updatedAt: Date.now() });
  // Un livre lu autrefois garde sa date, ou aucune : il ne gonfle pas les statistiques de l'année.
  const full = b.status === 'encours' ? withStatus(b, 'encours')
    : b.status === 'lu' ? { ...withStatus(b, 'lu'), startedAt: null, finishedAt: b.finishedAt } : b;
  state.books.push(full); commit(); persist();
  return full;
}
/** Deux ISBN différents d'une série dont le tome manque : « Naruto » et « Naruto » peuvent être deux tomes. */
const otherTome = (a, b) => !!(a.isbn && b.isbn && a.isbn !== b.isbn && [a, b].some((x) => x.series && x.volume == null && norm(x.title) === norm(x.series)));
const duplicate = (b, exceptId) => state.books.find((o) => o.id !== exceptId
  && ([b.isbn, ...(b.isbns || [])].some((i) => hasIsbn(o, i)) || (bookKey(o) === bookKey(b) && !otherTome(b, o))
    // La série peut n'être connue que d'un côté : le titre et l'auteur suffisent alors.
    || ((b.volume == null || o.volume == null) && norm(o.title) === norm(b.title) && norm(o.authors[0]) === norm(b.authors[0]) && !otherTome(b, o))));
const catalog = () => [...found.items, ...CATALOG];
const picks = (after, count) => recommend({ ...state, catalog: catalog(), lists: found.series }, { after, count })
  .map((p) => (p.known || p.item.cover ? p : { ...p, item: { ...p.item, ...found.details[bookKey(p.item)] } }));

/** Va chercher la couverture des livres proposés, une seule fois par livre. */
async function dressPicks() {
  if (!navigator.onLine) return;
  const todo = shownPicks.filter((p) => !p.known && !p.item.cover && !(bookKey(p.item) in found.details));
  todo.forEach((p) => { found.details[bookKey(p.item)] = null; });
  const got = await Promise.all(todo.map(async (p) => {
    const k = bookKey(p.item);
    try { found.details[k] = await details(p.item); return !!found.details[k]; } catch { delete found.details[k]; return false; }
  }));
  if (todo.length) saveFound();
  if (got.some(Boolean) && (sheet.open ? sheet.dataset.kind === 'next' : route().name === '')) repaintPicks();
}

// ---------- Séries reconnues toutes seules ----------
/** Va chercher les tomes d'une série, gardés un mois. Renvoie vrai si la liste a changé. */
const SEARCH = 3; // à augmenter quand la recherche de séries progresse : les échecs passés sont retentés
const loading = new Map();
function loadSeries(b, ref = b.ref) {
  const key = norm(b.series); const had = found.series[key];
  if (!key) return false;
  const known = !had?.tomes.length && builtin(b);
  if (known) found.series[key] = { ...known, at: 0 }; // montré tout de suite, les couvertures suivront
  if (!navigator.onLine) return false;
  if (had && had.v === SEARCH && Date.now() - had.at < (had.tomes.length ? 30 : 2) * DAY) return false;
  if (!loading.has(key)) {
    loading.set(key, tomesOf(b, ref || had?.ref).then((list) => {
      found.series[key] = list.tomes.length || !had ? { at: Date.now() - (list.weak ? 29 * DAY : 0), v: SEARCH, ...list } : { ...had, v: SEARCH, at: Date.now() };
      saveFound(); return true;
    }).catch(() => false).finally(() => loading.delete(key)));
  }
  return loading.get(key);
}
/** Garde le nom que porte déjà la série dans tes livres, si c'est la même au catalogue. */
function sameName(r) {
  const key = r.ref && Object.keys(found.series).find((k) => found.series[k].ref === r.ref);
  const mine = key && state.books.find((b) => norm(b.series) === key);
  return mine ? { ...r, series: mine.series } : r;
}
/** Le nom de série d'un livre trouvé, écrit comme dans tes livres : « Star Wars - Republic commando » rejoint « Republic Commando ». */
function tidyName(b) {
  if (!b.series) return b;
  const name = seriesName(b.series, b.authors);
  const mine = state.books.find((o) => o.series && norm(seriesName(o.series, o.authors)) === norm(name));
  return { ...b, series: mine?.series || name };
}
/** Complète la série des livres déjà là, une seule fois par livre, puis la liste des tomes. */
let tidying = false;
async function tidySeries() {
  if (tidying || !navigator.onLine) return;
  tidying = true; let news = false;
  // Un livre dont la recherche échoue n'empêche pas les autres ; il sera retenté au prochain passage.
  const tried = new Set();
  for (;;) {
    const asked = state.books.find((b) => !b.series && !tried.has(b.id) && !(found.looked[bookKey(b)] >= SEARCH));
    if (!asked) break;
    tried.add(asked.id);
    try {
      const r = await seriesOf(asked); const i = state.books.findIndex((b) => b.id === asked.id);
      found.looked[bookKey(asked)] = SEARCH; saveFound();
      if (!r || i < 0 || state.books[i].series || state.books[i].title !== asked.title) continue;
      const { series, volume, ref, title } = sameName(r);
      if (state.books.some((b) => bookKey(b) === bookKey({ series, volume }))) continue;
      // `updatedAt` ne bouge pas : ce n'est pas une lecture.
      state.books[i] = { ...state.books[i], series, volume, ...(title ? { title } : {}) }; commit();
      loadSeries(state.books[i], ref); showTidied(); news = true;
    } catch { /* catalogue injoignable pour ce livre */ }
  }
  for (const s of seriesMap(state.books).values()) news = await loadSeries(s.books.find((b) => b.title !== label(b)) || s.books[0]) || news;
  tidying = false;
  if (news) showTidied();
}
/** Redessine la page ouverte, sauf si une saisie est en cours. */
function showTidied() {
  if (['', 'livres', 'livre'].includes(route().name) && !sheet.open && !document.activeElement?.matches('input, textarea')) render();
}

// ---------- Résumés ----------
// Ceux des catalogues restent dans `found`, retrouvables à tout moment ; seul un résumé écrit à la main est dans la fiche.
const synKey = (b) => `${bookKey(b)}|${b.isbn || ''}`;
const synopsis = (b) => (b.synopsis ? { text: b.synopsis } : found.synopsis?.[synKey(b)] || null);
const seeking = new Map();
/** Cherche le résumé d'un livre, une seule fois ; un livre sans résumé est retenté après deux semaines. Renvoie faux si les catalogues ne répondent pas. */
function loadSynopsis(b) {
  const key = synKey(b); const had = synopsis(b);
  if (had && (had.text || Date.now() - had.at < 14 * DAY)) return true;
  if (!navigator.onLine) return false;
  if (!seeking.has(key)) {
    seeking.set(key, synopsisOf(b).then((r) => { (found.synopsis ||= {})[key] = { at: Date.now(), ...r }; saveFound(); return true; })
      .catch(() => false).finally(() => seeking.delete(key)));
  }
  return seeking.get(key);
}
function synopsisBlock(b, state) {
  const s = synopsis(b); const mine = !sheet.open;
  if (s?.text) {
    const from = [s.volume && 'Résumé du tome 1, faute de mieux', s.source && `Source : ${s.source}`].filter(Boolean).join('. ');
    return h`<h2>Résumé</h2><p class="synopsis">${s.text}</p><button type="button" class="btn quiet synMore" data-act="syn-more" aria-expanded="false" hidden>Lire la suite</button>
      ${from && h`<p class="small soft">${from}</p>`}`;
  }
  if (state === 'wait') return h`<h2>Résumé</h2><p class="small soft" role="status">Recherche du résumé…</p>`;
  if (!mine) return '';
  return h`<h2>Résumé</h2><p class="small soft">${state === 'fail' ? 'Les catalogues ne répondent pas. Le résumé sera cherché à la prochaine ouverture.' : 'Aucun résumé en français trouvé. Tu peux en écrire un avec « Modifier ».'}</p>`;
}
/** Remplit le bloc du résumé sans redessiner la page : un avis en cours de saisie est gardé. */
async function showSynopsis(b) {
  const el = $('#synopsis', sheet.open ? sheet : view); if (!el) return;
  const paint = (state) => {
    el.innerHTML = put(synopsisBlock(b, state)); const p = $('.synopsis', el);
    if (p) $('.synMore', el).hidden = p.scrollHeight <= p.clientHeight + 2;
  };
  const job = loadSynopsis(b); if (job instanceof Promise) paint('wait');
  const ok = await job; if (el.isConnected) paint(ok ? '' : 'fail');
}

let finding = false;
async function refreshFound() {
  const queries = discoveryQueries(state.books);
  const sig = JSON.stringify(queries);
  if (finding || !queries.length || !navigator.onLine) return;
  if (found.sig === sig && Date.now() - found.at < 7 * DAY) return;
  finding = true;
  try {
    const items = await discover(queries);
    Object.assign(found, { at: Date.now(), sig, items }); saveFound();
    if (route().name === '' && !sheet.open) render();
  } catch { /* hors ligne ou catalogue en panne : la sélection intégrée suffit */ } finally { finding = false; }
}

// ---------- Pages ----------
const TABS = [['', 'home', 'Accueil'], ['livres', 'books', 'Livres'], ['ajouter', 'plus', 'Ajouter'], ['stats', 'stats', 'Stats'], ['reglages', 'gear', 'Réglages']];
const unescapeUrl = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const route = () => { const [name = '', id = '', sub = ''] = location.hash.replace(/^#\/?/, '').split('/'); return { name, id, sub: unescapeUrl(sub) }; };
const go = (path) => { if (location.hash === `#/${path}`) render(); else location.hash = `#/${path}`; };

const ui = { q: '', year: new Date().getFullYear(), month: null, sview: 'profil', taste: 'tout', by: 'genre', all: false, cal: 0, fil: null, mood: 'tout', from: 0, update: '', results: null, searching: '', error: '', draft: null };
let shownPicks = [];

const SOURCES = { suite: 'Suite de série', pile: 'Dans ta pile', decouverte: 'À découvrir' };
const sourceText = (p) => `${SOURCES[p.source]}${p.known && !p.item.owned ? ', à acheter' : ''}`;
const pickButtons = (p, i) => h`${p.known ? h`<button class="btn main" data-act="pick-start" data-v="${i}">Commencer</button>`
  : h`<button class="btn main" data-act="pick-add" data-v="${i}">Ajouter à ma pile</button>`}
  <button class="btn quiet" data-act="pick-hide" data-v="${i}" aria-label="Pas maintenant : ${label(p.item)}">Pas maintenant</button>`;
function pickCards(list) {
  shownPicks = list;
  return h`<div class="stack">${list.map((p, i) => h`<article class="card pick">
    ${cover(p.item)}
    <div class="grow">
      <p class="src">${sourceText(p)}</p>
      <h3>${label(p.item)}</h3>
      <p class="small soft">${(p.item.authors || []).join(', ')}</p>
      <p class="why">${p.reason}</p>
      <div class="row">${pickButtons(p, i)}</div>
    </div></article>`)}</div>`;
}
function pickSheet(i) {
  const p = shownPicks[i]; const b = p.item;
  sheet.dataset.kind = 'pick';
  openSheet(h`<div class="stack"><div class="pick">${cover(b, 'mid')}<div class="grow"><p class="src">${sourceText(p)}</p><h2>${label(b)}</h2>
    <p class="small soft">${(b.authors || []).join(', ')}</p><p class="why">${p.reason}</p></div></div>
    <div id="synopsis"></div>
    <div class="stack" style="gap:4px">${pickButtons(p, i)}</div></div>`);
  showSynopsis(b);
}

const progressText = (b) => (b.unit === 'pages' && b.pages ? `Page ${b.page || 0} sur ${b.pages}, ${progress(b)} %`
  : b.unit === 'pages' && b.page ? `Page ${b.page}` : `${progress(b)} %`);

function goalBlock() {
  const year = new Date().getFullYear(); const goal = state.goals[year];
  if (!goal) return '';
  const { count } = stats(state.books, year);
  const pace = goalPace(goal, count);
  const msg = count >= goal ? 'Objectif atteint.' : pace > 0 ? `${n2(pace, 'livre')} d’avance.` : pace < 0 ? `${n2(-pace, 'livre')} de retard.` : 'Tu es dans le rythme.';
  return h`<section><div class="head"><h2>Objectif ${year}</h2><span class="num">${count} sur ${goal}</span></div>
    <div class="bar" role="progressbar" aria-label="Objectif annuel" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(count, goal)}"><i style="width:${Math.min(100, (count / goal) * 100)}%"></i></div>
    <p class="small soft" style="margin-top:8px">${msg}</p></section>`;
}

/** Les livres lus, le plus récent d'abord ; ceux lus autrefois, sans date, viennent après. */
const lastRead = () => readBooks(state.books).sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0) || b.addedAt - a.addedAt);
const starsOf = (n) => h`<span class="starline" role="img" aria-label="${n} sur 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
function readRow(books) {
  if (!books.length) return '';
  const year = new Date().getFullYear(); const { count } = stats(state.books, year);
  return h`<section><div class="head"><h2>Lus avant</h2><a class="headLink num" href="#/stats">${count ? `${count} en ${year}` : 'Stats'}</a></div>
    <div class="lastRead">${books.map((b) => h`<a href="#/livre/${b.id}" aria-label="${label(b)}${b.rating ? `, ${b.rating} sur 5` : ', sans note'}">${cover(b, 'fill')}
      <span>${b.rating ? starsOf(b.rating) : 'À noter'}</span></a>`)}</div></section>`;
}
const IDEAS = 6;
/** Les propositions qui ne sont pas dans le fil, selon l'envie choisie ; en toucher une ouvre ses actions. */
function ideaBlock(list) {
  const all = moods(list, state.books); if (!all.length) return '';
  const mood = all.find((m) => m.key === ui.mood) || all[0]; const n = mood.list.length;
  // Au bout de la liste, on reprend au début.
  const ideas = Array.from({ length: Math.min(IDEAS, n) }, (_, i) => mood.list[(ui.from + i) % n]);
  const start = shownPicks.length; shownPicks.push(...ideas);
  return h`<section id="ideas"><h2>Envie de quoi ?</h2>
    <div class="chips" role="group" aria-label="Choisir une envie">${all.map((m) => chip('mood', m.key, m.name, m === mood))}</div>
    <div class="tiles ideaTiles">${ideas.map((p, i) => h`<button type="button" class="tile" data-act="pick-open" data-v="${start + i}">${cover(p.item, 'fill')}
      <b>${label(p.item)}</b><span class="state">${sourceText(p)}</span></button>`)}</div>
    ${n > IDEAS && h`<button type="button" class="btn wide" data-act="more-ideas">Montre-m’en d’autres</button>`}</section>`;
}
/** Les tomes qui sortent bientôt ou viennent de sortir, dans mes séries. */
function newsBlock() {
  const list = newTomes().slice(0, 4); if (!list.length) return '';
  return h`<section><h2>Nouveaux tomes</h2>${list.map((t) => {
    const name = `${t.series}, tome ${t.volume}`; const b = t.book || { ...tomeOf(t), title: name };
    return h`<div class="newTome"><a href="${rayLink('serie', t.key)}">${cover(b, 'row')}<span><b>${name}</b><span class="small ${t.out ? 'soft' : 'soon'}">${says(t)}</span></span></a>
      ${t.book ? h`<span class="small soft">Noté</span>` : h`<button type="button" class="btn" data-act="tome-buy" data-v="${t.key}#${t.volume}" aria-label="Mettre ${name} à acheter">À acheter</button>`}</div>`; })}</section>`;
}
const tomeOf = (t) => tomeItem(t.series, t.volume, t.near, found.series[t.key]);
/** Change les idées sans redessiner le reste de l'accueil ; le bouton touché garde le focus. */
function repaintIdeas(focus) {
  const el = $('#ideas'); if (!el) return;
  const list = picks(null, Infinity);
  shownPicks = shownPicks.slice(0, 1); // la proposition du fil garde sa place
  const tall = el.offsetHeight; el.outerHTML = put(ideaBlock(list.slice(1)));
  if ($('#ideas')) $('#ideas').style.minHeight = `${tall}px`; // une liste plus courte ne fait pas sauter la page
  $(`#ideas ${focus}`)?.focus({ preventScroll: true });
  learnTints(); dressPicks();
}

// Le fil : le dernier livre lu, la lecture en cours et la première proposition. Un livre est au centre, l'écran prend sa couleur.
let thread = [];
/** La lecture en cours est au centre par défaut, sinon la proposition, sinon le dernier lu. */
const threadAt = () => { const at = (role) => thread.findIndex((x) => x.role === role); return Math.max(0, [ui.fil, 'cur', 'next', 'lu'].map(at).find((i) => i >= 0) ?? 0); };
const subtitle = (b) => [b.series && b.volume != null && b.title && b.title !== label(b) && b.title, ...(b.authors || [])].filter(Boolean).join(', ');
function threadPanel({ role, book: b, pick }) {
  const title = (tag) => h`<h1>${label(b)}</h1><p class="who1"><b>${tag}</b>${subtitle(b) && `, ${subtitle(b)}`}</p>`;
  if (role === 'cur') {
    return h`${title('En cours')}<div class="bar" role="progressbar" aria-label="Progression" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress(b)}"><i style="width:${progress(b)}%"></i></div>
      <p class="ends num">${b.unit === 'pages' && b.page ? h`<span>Page ${b.page}${b.pages ? ` sur ${b.pages}` : ''}</span>` : h`<span></span>`}<span>${progress(b)} %</span></p>
      <div class="pair"><button class="btn main" data-act="progress" data-v="${b.id}">Mettre à jour</button><button class="btn" data-act="finish" data-v="${b.id}">J’ai fini</button></div>`;
  }
  if (role === 'lu') {
    return h`${title(b.finishedAt ? `Lu le ${new Date(b.finishedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'Lu')}
      <p class="say">${b.rating ? starsOf(b.rating) : 'Pas encore de note.'} ${b.review}</p>
      <div class="pair"><a class="btn main" href="#/livre/${b.id}">${b.rating ? 'Voir la fiche' : 'Noter'}</a><button class="btn" data-act="all-read">Tous mes lus</button></div>`;
  }
  return h`${title(sourceText(pick))}<p class="say">${pick.reason}</p><div class="pair">${pickButtons(pick, shownPicks.indexOf(pick))}</div>`;
}
function threadBlock(others) {
  const at = threadAt();
  const under = { cur: () => 'En cours', lu: ({ book: b }) => (b.rating ? starsOf(b.rating) : 'À noter'), next: ({ pick }) => SOURCES[pick.source] };
  return h`<section class="hero filHero" ${tinted(thread[at].book)}>
    <div class="fil">${thread.map((x, i) => h`<button type="button" data-act="fil" data-v="${i}" style="--at:${i - at}" aria-pressed="${i === at}" aria-label="${{ lu: 'Dernier lu', cur: 'En cours', next: 'Pour la suite' }[x.role]} : ${label(x.book)}">
      ${cover(x.book, 'mid')}<span class="under" aria-hidden="true">${under[x.role](x)}</span></button>`)}</div>
    <div class="filPanel" aria-live="polite">${threadPanel(thread[at])}</div>
    ${others.map((b) => h`<button type="button" class="alsoRow" data-act="progress" data-v="${b.id}" aria-label="Mettre à jour ${label(b)}, ${progress(b)} %">${cover(b, 'mini')}<b>${label(b)}</b><span class="num">${progress(b)} %</span></button>`)}
  </section>`;
}
/** Amène un livre au centre sans redessiner la page, pour que les couvertures glissent. */
function moveThread(i) {
  const hero = $('.filHero', view); const x = thread[i];
  if (!hero || !x) return;
  ui.fil = x.role;
  hero.querySelectorAll('.fil button').forEach((el, n) => { el.style.setProperty('--at', n - i); el.setAttribute('aria-pressed', n === i); });
  Object.entries(tint(x.book.cover, tintName(x.book))).forEach(([k, v]) => hero.style.setProperty(`--${k}`, v));
  Object.assign(hero.dataset, { tint: x.book.cover || '', name: tintName(x.book) });
  $('.filPanel', hero).innerHTML = put(threadPanel(x));
  dressPage();
}

function home() {
  if (!state.books.length) {
    return h`<h1>Commence par quelques livres</h1>
      <p class="soft top">Ajoute ceux que tu as adorés avec leur note, et ceux que tu as abandonnés. Les conseils partent de là.</p>
      <div class="stack top"><a class="btn main" href="#/ajouter">Ajouter un livre</a><button class="btn" data-act="import">Reprendre une sauvegarde</button></div>
      <section><h2>Pour démarrer</h2>${pickCards(picks())}</section>`;
  }
  const current = state.books.filter((b) => b.status === 'encours').sort((a, b) => b.updatedAt - a.updatedAt);
  const stale = current.find((b) => Date.now() - b.updatedAt > 5 * DAY);
  const list = picks(null, Infinity); shownPicks = list.slice(0, 1);
  const [hero, ...others] = current; const read = lastRead();
  thread = [read[0] && { role: 'lu', book: read[0] }, hero && { role: 'cur', book: hero }, list[0] && { role: 'next', book: list[0].item, pick: list[0] }].filter(Boolean);
  return h`${thread.length ? threadBlock(others) : h`<h1>Que lire ensuite ?</h1><p class="soft top">Rien à proposer pour l’instant. Ajoute des livres à ta pile ou note ceux que tu as lus.</p>`}
    ${stale && h`<p class="small soft top">${label(stale)} n’a pas bougé depuis ${n2(Math.floor((Date.now() - stale.updatedAt) / DAY), 'jour')}.</p>`}
    ${newsBlock()}${readRow(read.slice(1, 6))}${ideaBlock(list.slice(1))}
    ${goalBlock()}
    ${backupCard()}`;
}
function backupCard() {
  const auto = native.backsUp && native.backupState();
  if (auto && backupStuck(auto)) return h`<section class="card"><h3>La sauvegarde ne part plus</h3><p class="small soft" style="margin:4px 0 12px">${auto.at ? `La dernière date du ${fdate(auto.at)}.` : 'Rien n’a encore été envoyé.'}</p><a class="btn" href="#/reglages">Voir la sauvegarde</a></section>`;
  if (auto?.on || Date.now() - (state.lastExport || state.createdAt) < 30 * DAY) return '';
  return h`<section class="card"><h3>Pense à sauvegarder</h3><p class="small soft" style="margin:4px 0 12px">Tes livres sont seulement sur ce téléphone.</p>${auto ? h`<button class="btn" data-act="backup-help">Activer la sauvegarde automatique</button>` : h`<button class="btn" data-act="export">Enregistrer une sauvegarde</button>`}</section>`;
}

function line(b) {
  const bits = `${KINDS[b.kind]}, ${copiesText(b)}`;
  return h`<a class="item" href="#/livre/${b.id}">${cover(b)}<div><h3>${label(b)}</h3>
    <p class="small soft">${b.authors.join(', ')}</p>
    <p class="small soft">${b.status === 'encours' ? h`<span class="num">En cours, ${progressText(b).toLowerCase()}</span>` : b.rating ? h`${STATUSES[b.status]} ${starText(b.rating)}` : STATUSES[b.status]}</p>
    <p class="small soft">${bits}</p></div></a>`;
}
/** Un livre vu par la tranche : largeur selon les pages, hauteur selon le type, pointillés s'il reste à acheter. */
const TALL = { roman: 142, manga: 130, comic: 150, bd: 156 };
function spine(b, link = true) {
  const w = Math.round(Math.min(60, Math.max(42, 34 + (b.pages || 200) / 22)));
  const name = b.series && b.volume != null ? b.series : label(b);
  const says = [label(b), STATUSES[b.status].toLowerCase(), b.status === 'encours' && `${progress(b)} %`, !b.owned && 'à acheter'].filter(Boolean).join(', ');
  if (!link) return h`<span class="spine" role="img" aria-label="${label(b)}" ${tinted(b)}><span class="body" style="width:${w}px;height:${TALL[b.kind] || 142}px"><span class="name">${name}</span><span class="num">${b.volume}</span></span></span>`;
  return h`<a class="spine ${b.owned ? '' : 'missing'} ${b.status === 'encours' ? 'reading' : ''}" href="#/livre/${b.id}" aria-label="${says}" ${tinted(b)}>
    <span class="body" style="width:${w}px;height:${TALL[b.kind] || 142}px"><span class="name">${name}</span>${b.volume != null && b.series ? h`<span class="num">${b.volume}</span>` : ''}</span></a>`;
}
const shelf = (content) => h`<div class="shelf"><div class="rail">${content}</div></div>`;
/** Ce qu'il reste à acheter : « À acheter », ou « Epub à acheter » quand l'autre format est déjà là. */
const toBuy = (b) => { const copies = copiesOf(b); return b.owned ? Object.keys(copies).filter((f) => !copies[f]).map((f) => `${FORMATS[f]} à acheter`)[0] : 'À acheter'; };
/** La couverture dans l'onglet Livres : en fantôme tant que le livre n'est possédé dans aucun format. */
const shown = (b, size = '') => cover(b, `${size} ${b.owned ? '' : 'ghosted'}`);
const tileOf = (b, buying) => h`<a class="tile" href="#/livre/${b.id}" aria-label="${label(b)}, ${STATUSES[b.status].toLowerCase()}${b.rating ? `, ${b.rating} sur 5` : ''}${toBuy(b) ? `, ${toBuy(b).toLowerCase()}` : ''}">${shown(b, 'fill')}
  <span class="state">${buying ? toBuy(b) : stateOf(b)}</span></a>`;
const stateOf = (b) => (b.status === 'encours' ? h`<em class="num">${progress(b)} %</em>` : !b.owned ? 'À acheter' : b.rating ? starText(b.rating) : STATUSES[b.status]);
const rayLink = (kind, key) => `#/livres/${kind}/${encodeURIComponent(key)}`;

const SHELVES = { encours: 'En cours', alire: 'À lire', lu: 'Lus', abandonne: 'Abandonnés', acheter: 'À acheter' };
const RAYS = { serie: 'Séries', genre: 'Genres', auteur: 'Auteurs', statut: 'Statut' };
const GENRE_COLORS = {
  Fantasy: '#7a3d63', 'Science-fiction': '#33488a', Policier: '#7a2a32', Horreur: '#4b3a75', Aventure: '#7a4a1f', Historique: '#2f4f62',
  Romance: '#8a3558', Humour: '#6b5a16', 'Super-héros': '#1f5a80', Contemporain: '#2c5e58', Classique: '#5c4630', Essai: '#45515e',
};
/** Les rayons d'un onglet : [{ key, name, books }]. */
function raysOf(kind) {
  if (kind === 'genre') return groupBooks(state.books, (b) => b.genres, 'Sans genre');
  if (kind === 'auteur') return groupBooks(state.books, (b) => b.authors, 'Sans auteur');
  return Object.entries(SHELVES).map(([key, name]) => ({ key, name, books: state.books.filter((b) => (key === 'acheter' ? toBuy(b) : b.status === key)).sort(bySeries) })).filter((r) => r.books.length);
}
const readCount = (books) => books.filter((b) => b.status === 'lu').length;
/** Une série en une seule vignette : ses couvertures empilées, et où j'en suis. */
function pileOf({ key, name, books }) {
  const all = seriesMap(state.books).get(key).books; const read = readCount(all); const total = Math.max(state.totals[key] || 0, all.length);
  const now = all.find((b) => b.status === 'encours');
  const says = now ? `Tome ${now.volume}, ${progress(now)} %` : read === total ? 'Tout lu' : read ? `${read} sur ${total} lus` : all.every((b) => b.status === 'abandonne') ? 'Abandonnée' : 'À lire';
  const face = books.find((b) => b.owned) || books[0];
  return h`<a class="tile pile ${face.owned ? '' : 'wanted'} ${books.length > 2 ? 'thick' : ''}" href="${rayLink('serie', key)}" aria-label="${name}, ${n2(books.length, 'tome')}, ${says.toLowerCase()}" ${tinted(face)}>
    <span class="stackOf">${shown(face, 'fill')}<b class="count num">${books.length}</b></span>
    <span class="bar"><i style="width:${Math.round(100 * read / total)}%"></i></span><span class="state">${now ? h`<em class="num">${says}</em>` : says}</span></a>`;
}
const piled = (piles) => h`<div class="tiles ${piles.some((p) => p.books.length > 1) ? 'piled' : ''}">${piles.map((p) => (p.books.length > 1 ? pileOf(p) : tileOf(p.books[0])))}</div>`;
/** Des livres en vignettes ; les tomes d'une même série tiennent dans une pile, sauf si `apart`. */
const wall = (books, { apart, buying } = {}) => (prefs.view === 'etageres' ? h`${shelf(books.map((b) => spine(b)))}${books.some((b) => !b.owned) ? h`<p class="small soft" style="margin-top:14px">En pointillés : les livres à acheter.</p>` : ''}`
  : apart ? h`<div class="tiles">${books.map((b) => tileOf(b, buying))}</div>` : piled(pilesOf(books)));
const layoutSwitch = () => h`<div class="switch" role="group" aria-label="Affichage">${[['couvertures', 'Couvertures'], ['etageres', 'Étagères']].map(([k, t]) =>
  h`<button type="button" data-act="view" data-v="${k}" aria-pressed="${(prefs.view === 'etageres') === (k === 'etageres')}">${t}</button>`)}</div>`;
const section = (name, books) => (books.length ? h`<section><div class="head"><h2>${name[0]}</h2><span class="small soft">${name[1]}</span></div>${wall(books)}</section>` : '');

function library() {
  const { id: kind, sub } = route();
  if (sub && RAYS[kind]) return kind === 'serie' ? seriesPage(sub) : rayPage(kind, sub);
  const q = norm(ui.q); const tab = RAYS[prefs.ray] ? prefs.ray : 'serie';
  const top = h`<div class="head libHead"><h1>Mes livres</h1>${q || tab === 'serie' ? layoutSwitch() : ''}</div>
    <input type="search" id="q" placeholder="Titre, série ou auteur" aria-label="Chercher dans mes livres" value="${ui.q}">`;
  if (!state.books.length) return h`${top}<p class="empty">Ta bibliothèque est vide. <a class="btn" href="#/ajouter" style="margin-top:12px">Ajouter un livre</a></p>`;
  if (q) {
    const list = state.books.filter((b) => norm([b.title, b.series, ...b.authors].join(' ')).includes(q)).sort(bySeries);
    return h`${top}${list.length ? section([n2(list.length, 'livre trouvé', 'livres trouvés'), ''], list)
      : h`<p class="empty">Aucun livre ne correspond. <a class="btn" href="#/ajouter" style="margin-top:12px">Ajouter un livre</a></p>`}`;
  }
  return h`${top}<div class="switch rays" role="group" aria-label="Ranger par">${Object.entries(RAYS).map(([k, t]) =>
    h`<button type="button" data-act="ray" data-v="${k}" aria-pressed="${k === tab}">${t}</button>`)}</div>${shopRow()}${loansRow()}${tab === 'serie' ? seriesTab() : tab === 'genre' ? genreTiles() : rayRows(tab)}`;
}
function seriesTab() {
  const list = [...state.books].sort(bySeries); const inSeries = (b) => b.series && b.volume != null;
  const series = list.filter(inSeries); const lone = list.filter((b) => !inSeries(b));
  return h`${section(['Séries', n2(pilesOf(series).length, 'série')], series)}${section(['Livres seuls', n2(lone.length, 'livre')], lone)}`;
}
/** Une couverture par série, celles qui ont une image d’abord. */
const faces = (books, n) => { const one = pilesOf([...books].sort(bySeries)).map((p) => p.books.find((b) => b.owned) || p.books[0]); return [...one.filter(hasCover), ...one.filter((b) => !hasCover(b))].slice(0, n); };
const genreTiles = () => h`<div class="genres">${raysOf('genre').map((r) => h`<a href="${rayLink('genre', r.key)}" ${GENRE_COLORS[r.name] ? h`style="background:${GENRE_COLORS[r.name]}"` : ''}>
  <b>${r.name}</b><span>${n2(r.books.length, 'livre')}</span><span class="faces" aria-hidden="true">${faces(r.books, 2).map((b) => shown(b))}</span></a>`)}</div>`;
const rayRows = (kind) => h`<div class="top">${raysOf(kind).map((r) => { const read = readCount(r.books);
  return h`<a class="item" href="${kind === 'statut' && r.key === 'acheter' ? '#/acheter' : rayLink(kind, r.key)}">${shown(faces(r.books, 1)[0], 'row')}<div><h3>${r.name}</h3>
    <p class="small soft">${n2(r.books.length, 'livre')}${kind === 'statut' ? '' : read === r.books.length ? ', tout lu' : read ? `, ${n2(read, 'lu')}` : ''}</p></div></a>`; })}</div>`;
const rayHead = (kind, name, sub, side) => h`<button class="btn quiet" style="margin-left:-10px" data-act="ray-back" data-v="${kind}">${icon('back')}${RAYS[kind]}</button>
  <div class="head rayHead"><div><h1>${name}</h1><p class="soft">${sub}</p></div>${side}</div>`;
function rayPage(kind, key) {
  const r = raysOf(kind).find((x) => x.key === key);
  if (!r) return h`${rayHead(kind, 'Rayon vide', 'Plus aucun livre ici.', '')}`;
  const read = readCount(r.books);
  // En cours et à acheter : on cherche un tome précis, pas une série.
  const apart = kind === 'statut' && ['encours', 'acheter'].includes(key);
  return h`${rayHead(kind, r.name, `${n2(r.books.length, 'livre')}${kind !== 'statut' && read ? `, ${n2(read, 'lu')}` : ''}`, layoutSwitch())}${wall([...r.books].sort(bySeries), { apart, buying: key === 'acheter' })}`;
}
function seriesPage(key) {
  const s = seriesMap(state.books).get(key); if (!s) return h`${rayHead('serie', 'Série introuvable', 'Plus aucun tome ici.', '')}`;
  const read = readCount(s.books); const total = state.totals[key]; const absent = absentOf(s); const all = [...s.books, ...absent].sort((x, y) => x.volume - y.volume); const who = [...new Set(s.books.flatMap((b) => b.authors))].slice(0, 3).join(', ');
  return h`${rayHead('serie', s.name, h`${who && h`${who}<br>`}${total ? `${read} lus sur ${total} tomes` : `${n2(s.books.length, 'tome')}, ${n2(read, 'lu')}`}`, h`<button class="btn quiet" data-act="series" data-v="${key}">Gérer</button>`)}
    <div class="tiles four">${all.map((b) => (!b.id ? absentTile(b, s) : h`<a class="tile" href="#/livre/${b.id}" aria-label="${label(b)}, ${STATUSES[b.status].toLowerCase()}${b.rating ? `, ${b.rating} sur 5` : ''}${toBuy(b) ? `, ${toBuy(b).toLowerCase()}` : ''}">${shown(b, 'fill')}
      <span class="state"><b class="num">Tome ${b.volume}</b><br>${stateOf(b)}</span></a>`))}</div>`;
}
/** Un tome absent de l'appli, à sa place ; le toucher propose de l'ajouter. */
const absentTile = (t, s) => h`<button type="button" class="tile absent" data-act="add-tome" data-v="${s.key}#${t.volume}" aria-label="Ajouter le tome ${t.volume}${t.title ? ` : ${t.title}` : ''}, ${t.says ? t.says.toLowerCase() : 'il te manque'}">
  <span class="slot">${cover({ title: '', series: s.name, volume: t.volume, authors: [], cover: t.cover || '' }, 'fill')}<b class="num">${t.volume}</b></span><span class="state"><b class="num">Tome ${t.volume}</b><br>${t.says ? h`<span class="soon">${t.says}</span>` : 'Manque'}</span></button>`;
/** Les tomes que je n'ai pas, et la place du prochain. */
function absentOf(s) {
  const ghosts = absentTomes(s.books, found.series[s.key], state.totals[s.key]); const next = nextInSeries(s, state.totals, found.series);
  if (next && !next.known && !ghosts.some((t) => t.volume === next.item.volume)) ghosts.push({ volume: next.item.volume, title: '' });
  for (const n of newTomes().filter((x) => x.key === s.key && !x.book)) {
    const t = ghosts.find((x) => x.volume === n.volume); const says1 = says(n);
    if (t) ghosts[ghosts.indexOf(t)] = { ...t, says: says1 }; else ghosts.push({ volume: n.volume, title: '', says: says1 });
  }
  return ghosts;
}
/** Tous les tomes d'une série, avec la place du prochain s'il n'est pas encore dans l'appli. */
function seriesBlock(b) {
  if (!b.series || b.volume == null) return '';
  const key = norm(b.series); const s = seriesMap(state.books).get(key); const total = state.totals[key];
  const read = readCount(s.books); const ghosts = absentOf(s);
  const all = [...s.books, ...ghosts].sort((x, y) => x.volume - y.volume);
  return h`<section><div class="head"><div><h2>La série</h2><p class="small soft">${total ? `${read} lus sur ${total} tomes` : n2(read, 'tome lu', 'tomes lus')}</p></div>
    <button class="btn quiet" data-act="series" data-v="${key}">Gérer</button></div>
    ${tomes(all, b.kind, key, b.series, b.id)}
    ${all.length > MANY ? h`<p class="small soft" style="margin-top:12px">En couleur : les tomes lus.${!ghosts.length && s.books.some((o) => !o.owned) ? ' En pointillés : à acheter.' : ''}</p>` : ''}
    ${ghosts.length ? h`<p class="small soft" style="margin-top:${all.length > MANY ? 2 : 10}px">En pointillés : les tomes que tu n’as pas. Touche un tome pour l’ajouter.</p>` : ''}</section>`;
}
/** Une étagère, ou des numéros quand la série est longue : tout tient en largeur, sans défiler. */
const MANY = 14;
const tomes = (all, kind, key, series, here) => (all.length > MANY ? h`<div class="nums">${all.map((t) => number(t, key, here))}</div>`
  : shelf(all.map((t) => (t.id ? spine(t, !!key) : ghost(t, kind, key, series)))));
function number(t, key, here) {
  const name = t.id ? [label(t), STATUSES[t.status].toLowerCase(), !t.owned && 'à acheter'].filter(Boolean).join(', ') : `Tome ${t.volume}${t.title ? ` : ${t.title}` : ''}`;
  const css = [t.id ? t.status : 'missing', t.id && !t.owned && 'missing', t.id && t.id === here && 'here'].filter(Boolean).join(' ');
  if (!key) return h`<span class="${css}" role="img" aria-label="${name}" ${t.id ? tinted(t) : ''}>${t.volume}</span>`;
  return t.id ? h`<a class="${css}" href="#/livre/${t.id}" aria-label="${name}" ${t.id === here ? h`aria-current="true"` : ''} ${tinted(t)}>${t.volume}</a>`
    : h`<button type="button" class="${css}" data-act="add-tome" data-v="${key}#${t.volume}" aria-label="Ajouter le ${name.replace('Tome', 'tome')}">${t.volume}</button>`;
}
/** La place d'un tome absent de l'appli ; sans `key`, il est seulement montré. */
function ghost(t, kind, key, series = '') {
  // « Harry Potter et la chambre des secrets » : sur une tranche étroite, seule la fin distingue les tomes.
  const short = series && t.title.startsWith(`${series} `) ? t.title.slice(series.length + 1) : t.title;
  const body = h`<span class="body" style="width:44px;height:${TALL[kind] || 142}px"><span class="name">${short || (key ? 'Ajouter' : 'Tome')}</span><span class="num">${t.volume}</span></span>`;
  return key ? h`<button type="button" class="spine missing" data-act="add-tome" data-v="${key}#${t.volume}" aria-label="Ajouter le tome ${t.volume}${t.title ? ` : ${t.title}` : ''}">${body}</button>`
    : h`<span class="spine missing" role="img" aria-label="Tome ${t.volume}${t.title ? ` : ${t.title}` : ''}">${body}</span>`;
}
/** Dans le formulaire d'ajout : la série reconnue et ses tomes. */
function draftSeries() {
  const d = ui.draft; const key = norm(d?.series); const list = found.series[key];
  if (!list?.tomes.length) return '';
  const own = state.books.filter((b) => norm(b.series) === key && b.volume != null && b.id !== d.id);
  const volume = Number(d.volume) || null;
  const mine = volume && !own.some((b) => b.volume === volume) ? [cleanBook({ ...d, volume })] : [];
  const all = [...own, ...mine, ...missingTomes([...own, ...mine], list)].sort((x, y) => x.volume - y.volume);
  return h`<p class="lab">La série : ${n2(list.tomes.length, 'tome trouvé', 'tomes trouvés')}</p>
    ${tomes(all, d.kind, '', d.series, mine[0]?.id ?? d.id)}
    <p class="small soft" style="margin-top:8px">En pointillés : les tomes que tu n’as pas. Seul le livre de cette fiche sera ajouté.</p>`;
}
/** Remplit la série du livre qu'on ajoute, sans toucher à ce qui est déjà saisi. */
async function fillSeries(d) {
  const paint = () => { const el = $('#d-series'); if (el && ui.draft === d) { el.innerHTML = put(draftSeries()); learnTints(); } };
  try {
    if (!d.series && d.title && !d.id && navigator.onLine) {
      const r = await seriesOf({ title: d.title, authors: d.authors });
      if (ui.draft !== d || d.series || !r) return;
      const { series, volume, ref } = sameName(r); Object.assign(d, { series, volume, ref, auto: true });
      const f = $('#book'); if (f) { f.series.value = series; f.volume.value = volume; }
    }
    if (d.series) { const news = loadSeries({ ...d, volume: Number(d.volume) || null }); paint(); if (await news) paint(); }
  } catch { /* hors ligne : la série se remplira plus tard */ }
}

function add() {
  return h`<h1>Ajouter un livre</h1>
    <form id="search" class="top"><div class="row" style="flex-wrap:nowrap"><input type="search" name="q" placeholder="Titre, auteur ou ISBN" aria-label="Titre, auteur ou ISBN" value="${ui.searching}" enterkeyhint="search" autocomplete="off"><button class="btn main">Chercher</button></div></form>
    <div class="two" style="margin-top:12px"><button class="btn" data-act="scan">${icon('scan')}Scanner</button><button class="btn" data-act="manual">Saisir à la main</button></div>
    <div id="results" aria-live="polite">${results()}</div>`;
}
function results() {
  if (ui.error) return h`<div class="card top"><p>${ui.error}</p><button class="btn top" data-act="manual">Saisir à la main</button></div>`;
  if (ui.results === 'attente') return h`<p class="empty">Recherche en cours…</p>`;
  if (!ui.results) return '';
  if (!ui.results.length) return h`<div class="card top"><p>Aucun livre trouvé pour « ${ui.searching} ».</p><button class="btn top" data-act="manual">Saisir à la main</button></div>`;
  return h`<section>${ui.results.map((b, i) => h`<button class="item" data-act="choose" data-v="${i}">${cover(b)}<div><h3>${label(b)}</h3>
    ${b.series && b.title !== label(b) ? h`<p class="small">${b.title}</p>` : ''}
    <p class="small soft">${b.authors.join(', ') || 'Auteur inconnu'}</p><p class="small soft">${KINDS[b.kind]}${b.pages ? `, ${b.pages} pages` : ''}${duplicate(b) ? ', déjà dans tes livres' : ''}</p></div></button>`)}</section>`;
}
async function runSearch(q) {
  Object.assign(ui, { searching: q, results: 'attente', error: '' });
  const paint = () => { const el = $('#results'); if (el) el.innerHTML = results(); };
  paint();
  try {
    const isbn = validIsbn(q);
    if (isbn) { await lookup(isbn); return; }
    const res = await search(q);
    if (ui.searching !== q) return;
    ui.results = res;
  } catch {
    if (ui.searching !== q) return;
    ui.results = null;
    ui.error = navigator.onLine ? 'Les catalogues ne répondent pas. Réessaie dans un moment, ou saisis le livre à la main.' : 'Pas de réseau : la recherche reviendra avec la connexion. Tu peux saisir le livre à la main.';
  }
  paint();
}
async function lookup(raw) {
  const isbn = isbn13(raw);
  const mine = state.books.find((b) => hasIsbn(b, isbn) || hasIsbn(b, isbn10(isbn)));
  if (mine) { ui.results = null; alreadyHere(mine, { papier: true }, isbn); return; }
  let book = null; let failed = false;
  try { book = await byIsbn(isbn); } catch { failed = true; }
  ui.results = null;
  const twin = book && duplicate(cleanBook(tidyName(sameName(book))));
  if (twin) { alreadyHere(twin, { papier: true }, isbn, book); return; } // un code-barres vient d'un livre papier
  openForm(book || { title: '', isbn });
  if (!book) toast(failed ? 'Catalogues injoignables : complète la fiche.' : 'Livre absent des catalogues : complète la fiche.');
}

let offered = null; // la fiche déjà là et l'exemplaire proposé : { id, copies, isbn, raw }
/** Un livre déjà dans l'appli : s'il apporte un autre format, propose de le noter sur la même fiche. */
function alreadyHere(b, copies, isbn = '', raw = null) {
  const next = addCopies(b, copies); const mine = copiesOf(b);
  if (sameCopies(next, mine) && !raw) { toast(b.loan ? `Tu l’as déjà : il est chez ${b.loan.to}.` : 'Ce livre est déjà dans ta bibliothèque.'); go(`livre/${b.id}`); return; }
  offered = { id: b.id, copies, isbn, raw }; sheet.dataset.kind = 'copies';
  const news = Object.keys(next).filter((f) => next[f] !== mine[f]).map((f) => `${f === 'epub' ? 'l’epub' : 'le papier'}${next[f] ? '' : ' à acheter'}`);
  openSheet(h`<div class="stack"><div class="pick">${cover(b, 'mid')}<div class="grow"><h2>Déjà dans tes livres</h2><p><b>${label(b)}</b></p>
      <p class="small soft">${b.authors.join(', ')}</p><p class="why">Sur ta fiche : ${copiesText(b)}${b.loan ? `, prêté à ${b.loan.to}` : ''}.</p></div></div>
    ${news.length ? h`<button class="btn main wide" data-act="copies-add">Ajouter ${news.join(' et ')}</button>` : ''}
    <button class="btn ${news.length ? 'quiet' : 'main'} wide" data-act="copies-see">Voir la fiche sans rien changer</button>
    ${raw && h`<button class="btn quiet wide" data-act="copies-other">C’est un autre livre</button>`}</div>`);
}

// ---------- Liste de courses ----------
/** Les livres achetés aujourd'hui restent dans la liste, cochés, pour pouvoir revenir en arrière. */
const boughtToday = () => (prefs.bought?.day === dayKey(Date.now()) ? prefs.bought.ids : []);
function setBought(id, yes) {
  const ids = boughtToday().filter((x) => x !== id);
  prefs.bought = { day: dayKey(Date.now()), ids: yes ? [...ids, id] : ids }; savePrefs();
  setCopies(id, { ...copiesOf(get(id)), papier: yes });
}
/** Dans Livres : l'entrée de la liste, dès qu'il y a quelque chose à trouver. */
function shopRow() {
  const { left, series, lone } = shopping(state.books); if (!left) return '';
  const names = [...series.map((s) => s.name), ...lone.map((x) => label(x.book))];
  return h`<a class="loansRow" href="#/acheter"><span class="bag">${icon('bag')}</span><span class="grow"><b>À acheter</b><span class="small soft">${n2(left, 'livre')} : ${names.length > 3 ? `${names.slice(0, 2).join(', ')} et ${names.length - 2} autres` : and(names)}</span></span>${icon('back')}</a>`;
}
function shopCell({ book: b, state: is }) {
  if (is === 'eu') return h`<span class="eu" role="img" aria-label="Tome ${b.volume}, tu l’as">${b.volume}</span>`;
  return h`<button type="button" class="${is}" data-act="shop-buy" data-v="${b.id}" aria-pressed="${is === 'achete'}" aria-label="Tome ${b.volume}, acheté">${b.volume}</button>`;
}
const GAPS = 12;
/** Les séries où il manque des tomes que l'appli ne connaît pas encore comme « à acheter ». */
const gapsOf = () => [...seriesMap(state.books).values()].filter((s) => !s.books.some((b) => b.status === 'abandonne'))
  .map((s) => ({ s, tomes: absentOf(s).sort((a, b) => a.volume - b.volume) })).filter((x) => x.tomes.length).sort((a, b) => a.s.key.localeCompare(b.s.key));
function shopPage() {
  const { left, series, lone, epub } = shopping(state.books, boughtToday()); const gaps = gapsOf(); const some = series.length + lone.length > 0;
  const missing = gaps.reduce((n, x) => n + x.tomes.length, 0);
  const card = (s, text, cells) => h`<section class="shopCard"><a href="${rayLink('serie', s.key)}">${cover(faces(s.books, 1)[0], 'mini')}<span><b>${s.name}</b><span class="small soft">${text}</span></span></a><div class="shopNums">${cells}</div></section>`;
  return h`<button class="btn quiet" style="margin-left:-10px" data-act="ray-back">${icon('back')}Livres</button>
    <h1 style="margin-top:4px">À acheter</h1><p class="soft">${left ? `${n2(left, 'livre')} à trouver` : some ? 'Tu as tout trouvé' : 'Rien dans ta liste pour l’instant'}</p>
    ${some ? h`<p class="shopKey small"><span><i></i>Tu l’as</span><span><i class="acheter"></i>À acheter</span><span><i class="achete"></i>Acheté</span></p>` : ''}
    ${series.map((s) => card(s, ownedText(s.books.filter((b) => !boughtToday().includes(b.id))), s.cells.map(shopCell)))}
    ${lone.length ? h`<section><h2>Livres seuls</h2>${lone.map(({ book: b, state: is }) => h`<div class="item shopLone"><a href="#/livre/${b.id}">${cover(b, 'row')}<span><b>${label(b)}</b><span class="small soft">${b.authors.join(', ')}</span></span></a>
      <button type="button" class="chip" data-act="shop-buy" data-v="${b.id}" aria-pressed="${is === 'achete'}">Acheté</button></div>`)}</section>` : ''}
    ${epub.length ? h`<section><h2>En epub</h2>${epub.map((b) => h`<a class="item" href="#/livre/${b.id}">${cover(b, 'row')}<div><h3>${label(b)}</h3><p class="small soft">${b.authors.join(', ')}</p></div></a>`)}</section>` : ''}
    ${missing ? h`<details class="shopGaps" ${ui.gaps ?? !some ? h`open` : ''}><summary>Il te manque aussi ${n2(missing, 'tome')}</summary><p class="small soft">Touche un numéro pour le mettre dans ta liste.</p>
      ${gaps.map(({ s, tomes: all }) => card(s, all.length > GAPS ? `Les ${GAPS} premiers sur ${all.length} manquants` : ownedText(s.books), all.slice(0, GAPS).map((t) => h`<button type="button" class="manque" data-act="shop-want" data-v="${s.key}#${t.volume}" aria-label="Mettre ${s.name}, tome ${t.volume} dans ma liste">${t.volume}</button>`)))}</details>` : ''}
    ${!some && !missing ? h`<p class="empty">Marque un livre « À acheter » sur sa fiche : il arrivera ici.</p>` : ''}
    <div class="shopBar"><button class="btn main wide" data-act="shop-scan">${icon('scan')}Scanner un livre</button></div>`;
}
function shopToggle(id) {
  setBought(id, !boughtToday().includes(id)); render(); $(`[data-act=shop-buy][data-v="${id}"]`)?.focus({ preventScroll: true });
}
const dropBook = (id) => { state.books = state.books.filter((x) => x.id !== id); commit(); };
function shopWant(v) {
  const [key, volume] = v.split('#'); const s = seriesMap(state.books).get(key); ui.gaps = true;
  const b = addBook({ ...tomeItem(s.name, Number(volume), s.books[0], found.series[key]), copies: { papier: false }, status: 'alire' });
  render(); toast(`${label(b)} est dans ta liste.`, () => { dropBook(b.id); render(); });
}

// Le scan en librairie : la caméra reste ouverte, la réponse s'affiche dessous.
let shopSeen = null; // { kind, book, isbn, raw, undo }
function shopScan() {
  shopSeen = null;
  openSheet(h`<div class="shopScan"><div class="video"><video playsinline muted></video><button type="button" class="torch" data-act="torch" aria-pressed="false" aria-label="Flash" hidden>${icon('flash')}</button></div><p class="soft small" id="scan-msg" tabindex="-1" autofocus aria-live="polite">Place le code-barres du livre dans le cadre.</p><div id="shop-answer" aria-live="polite"></div>
    <form id="isbn" class="row" style="flex-wrap:nowrap"><input name="isbn" inputmode="numeric" placeholder="Ou tape l’ISBN" aria-label="ISBN"><button class="btn">Valider</button></form><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
  sheet.dataset.kind = 'shop'; runCamera(shopLook, { keep: true });
}
const paintShop = () => { const el = $('#shop-answer', sheet); if (el) { el.innerHTML = put(shopAnswer()); learnTints(); } };
/** Un livre qui n'est sur aucune fiche. Sans numéro sûr, l'appli ne tranche pas : ce tome est peut-être déjà là. */
function unknown(raw, isbn) {
  // Un catalogue donne parfois la série pour seul titre : « Dreamland », sans tome.
  const s = raw.volume == null && seriesMap(state.books).get(norm(raw.series || raw.title));
  if (!s) return { kind: 'inconnu', book: raw, isbn, raw };
  const book = { ...raw, series: s.name }; return { kind: 'doute', book, isbn, raw: book, series: s };
}
async function shopLook(raw) {
  const isbn = isbn13(raw); const turn = shopSeen = { kind: 'attente', isbn }; paintShop();
  const mine = state.books.find((b) => hasIsbn(b, isbn) || hasIsbn(b, isbn10(isbn)));
  let next;
  if (mine) next = { kind: verdict(mine), book: mine, isbn };
  else {
    let hit = null; let failed = false;
    try { hit = await byIsbn(isbn); } catch { failed = true; }
    if (shopSeen !== turn) return; // un autre livre a été scanné entre-temps
    const book = hit && cleanBook({ ...tidyName(sameName(hit)), copies: { papier: true } }); const twin = book && duplicate(book);
    next = !book ? { kind: failed ? 'panne' : 'absent', isbn } : twin ? { kind: verdict(twin), book: twin, isbn, raw: book } : unknown(book, isbn);
  }
  shopSeen = next; paintShop();
}
function shopAnswer() {
  if (!shopSeen) return '';
  const { kind, book: b, raw, undo } = shopSeen; const mine = b && get(b.id); const s = b?.series && b.volume != null && seriesMap(state.books).get(norm(b.series));
  if (kind === 'attente') return h`<p class="answer" role="status">Je cherche ce livre…</p>`;
  const [css, sign, title, text] = {
    deja: ['non', 'close', 'Tu l’as déjà', b?.loan ? `Il est chez ${b.loan.to}.` : `En papier${b && copiesOf(b).epub ? ' et en epub' : ''}, ${STATUSES[b?.status]?.toLowerCase()}.`],
    epub: ['neuf', 'books', copiesOf(b).epub ? 'Tu l’as en epub' : 'Pas en papier', 'Tu ne l’as pas en papier.'],
    liste: ['oui', 'check', 'Il te le faut', 'Il est dans ta liste.'],
    inconnu: ['neuf', 'plus', 'Tu ne l’as pas', 'Il n’est pas dans ta liste.'],
    doute: ['doute', 'help', 'Quel tome ?', 'Les catalogues ne donnent pas son numéro. Regarde la couverture.'],
    absent: ['doute', 'help', 'Je ne le connais pas', 'Ce code n’est ni sur tes fiches, ni dans les catalogues.'],
    panne: ['doute', 'help', 'Je ne peux pas vérifier', 'Ce code n’est pas sur tes fiches, et les catalogues ne répondent pas.'],
    achete: ['oui', 'check', 'Acheté', 'C’est noté sur ta fiche.'], ajoute: ['neuf', 'check', 'Dans ta liste', 'Tu le retrouveras ici.'],
  }[kind];
  const go1 = (act, name, main) => h`<button type="button" class="btn ${main ? 'main' : ''} wide" data-act="shop-${act[0]}" data-v="${act[1] ?? ''}">${name}</button>`;
  const near = kind === 'doute' ? shopSeen.series : s;
  return h`<div class="answer ${css}" role="status"><span>${icon(sign)}</span><div><h2>${title}</h2><p>${text}</p></div></div>
    ${b && h`<div class="pick">${cover(b, 'thumb2')}<div class="grow"><b>${label(b)}</b><p class="small soft">${near ? `${ownedText(near.books)}.` : b.authors.join(', ')}</p></div></div>`}
    ${raw?.check === 'livre' ? h`<p class="small soft">Aucun catalogue ne confirme ce code-barres : vérifie que c’est le bon titre.</p>` : ''}
    <div class="stack">${['liste', 'inconnu'].includes(kind) ? go1(['take', 1], 'Je l’achète', true) : ''}${kind === 'epub' ? go1(['take', 1], 'Je l’achète en papier', true) : ''}
      ${['inconnu', 'epub'].includes(kind) ? go1(['take', 0], 'Mettre dans ma liste') : ''}
      ${['doute', 'absent', 'panne'].includes(kind) ? go1(['form'], kind === 'doute' ? 'L’ajouter avec son numéro' : 'Remplir sa fiche à la main') : ''}
      ${undo ? go1(['undo'], 'Annuler') : ''}${mine && raw && !undo ? go1(['other'], 'C’est un autre livre') : ''}
      ${mine ? h`<a class="btn quiet wide" href="#/livre/${mine.id}">Voir la fiche</a>` : ''}</div>`;
}
/** `v` : 1 pour un livre acheté, 0 pour l'ajouter à la liste. */
function shopTake(v) {
  const yes = v === '1'; const { book, isbn, raw } = shopSeen; const old = get(book.id); let b;
  if (old) { setCopies(old.id, copiesOf(old), isbn); if (yes) setBought(old.id, true); else setCopies(old.id, { ...copiesOf(old), papier: false }); b = get(old.id); }
  else { b = addBook({ ...raw, copies: { papier: yes }, status: 'alire' }); if (yes) setBought(b.id, true); }
  shopSeen = { kind: yes ? 'achete' : 'ajoute', book: b, isbn, undo: () => {
    if (old) { const i = state.books.findIndex((x) => x.id === old.id); if (i >= 0) state.books[i] = old; commit(); } else dropBook(b.id);
    if (prefs.bought) { prefs.bought.ids = boughtToday().filter((x) => x !== b.id); savePrefs(); }
  } };
  paintShop();
}

// ---------- Fiche : formulaire ----------
function openForm(raw, id) {
  ui.draft = { status: 'alire', kind: 'roman', genres: [], authors: [], rating: 0, ...(id ? raw : tidyName(sameName(raw))), ...withCopies(copiesOf(raw)), id };
  go(`fiche${id ? `/${id}` : ''}`);
  fillSeries(ui.draft);
}
function form() {
  const d = ui.draft;
  return h`<div class="row"><button class="btn quiet" style="margin-left:-10px" data-act="back" aria-label="Retour">${icon('back')}</button><h1>${d.id ? 'Modifier la fiche' : 'Nouvelle fiche'}</h1></div>
  <form id="book" class="stack top" style="gap:20px" novalidate>
    <div id="d-cover">${coverButton({ title: '', ...d }, 'mid')}</div>
    ${d.check === 'livre' && h`<p class="card small" role="status">Aucun catalogue ne confirme ce code-barres. Vérifie que c’est bien ton livre.</p>`}
    <button type="button" class="btn" data-act="right">Ce n’est pas le bon livre ?</button>
    <label class="f">Titre<input name="title" value="${d.title}" autocomplete="off"></label>
    <label class="f">Auteurs, séparés par des virgules<input name="authors" value="${(d.authors || []).join(', ')}" autocomplete="off"></label>
    <div class="three"><label class="f">Série<input name="series" value="${d.series}" list="series" autocomplete="off"></label><label class="f">Tome<input name="volume" inputmode="decimal" value="${d.volume}"></label></div>
    ${d.check === 'tome' && !d.volume && h`<p class="small" role="status">Les catalogues ne donnent pas le numéro du tome. S’il est sur la couverture, ajoute-le ici.</p>`}
    <datalist id="series">${[...new Set(state.books.map((b) => b.series).filter(Boolean))].map((s) => h`<option value="${s}">`)}</datalist>
    <div id="d-series" aria-live="polite">${draftSeries()}</div>
    ${!d.id && h`<div><p class="lab">Où en es-tu ?</p><div class="chips">${Object.entries(STATUSES).map(([k, t]) => chip('d-status', k, t, d.status === k))}</div></div>`}
    <div id="d-rating" ${d.id || !['lu', 'abandonne'].includes(d.status) ? h`hidden` : ''}><p class="lab">Ta note</p>${starPicker(d.rating)}</div>
    <div id="d-finished" ${d.status !== 'lu' ? h`hidden` : ''}><label class="f">Fini le, si tu t’en souviens<input type="date" name="finished" max="${isoDay(Date.now())}" value="${d.finished ?? (d.finishedAt ? isoDay(d.finishedAt) : '')}"></label>
      <p class="small soft" style="margin-top:6px">Sans date, le livre compte pour les conseils mais pas dans les statistiques.</p></div>
    <div><p class="lab">Type</p><div class="chips">${Object.entries(KINDS).map(([k, t]) => chip('d-kind', k, t, d.kind === k))}</div></div>
    <div><p class="lab">Genres, utiles pour les conseils</p><div class="chips">${GENRES.map((g) => chip('d-genre', g, g, d.genres.includes(g)))}</div></div>
    <div><p class="lab">Papier, epub, ou les deux</p><div id="d-copies">${copyChips('d-copy', d)}</div></div>
    <div class="two"><label class="f">Pages<input name="pages" inputmode="numeric" value="${d.pages}"></label><label class="f">ISBN<input name="isbn" inputmode="numeric" value="${d.isbn}"></label></div>
    <label class="f">Résumé<textarea name="synopsis" maxlength="5000" placeholder="Laisse vide pour le chercher tout seul">${d.synopsis ?? synopsis(d)?.text}</textarea></label>
    <button class="btn main wide">Enregistrer</button>
  </form>`;
}
function submitForm(el) {
  const data = Object.fromEntries(new FormData(el)); const d = ui.draft;
  if (!data.title.trim() && !data.series.trim()) { toast('Donne au moins un titre ou une série.'); el.title.focus(); return; }
  if (data.isbn.trim() && !validIsbn(data.isbn)) { toast('Cet ISBN n’est pas valide. Corrige-le ou laisse-le vide.'); el.isbn.focus(); return; }
  const old = d.id ? get(d.id) : null;
  const keep = d.finishedAt && data.finished === isoDay(d.finishedAt);
  const finishedAt = keep ? d.finishedAt : data.finished ? new Date(`${data.finished}T12:00`).getTime() : null;
  const book = cleanBook({ ...old, ...d, ...data, finishedAt: (old || d).status === 'lu' ? finishedAt : null, ...(old ? { status: old.status, rating: old.rating } : {}) });
  // Un résumé venu d'un catalogue et laissé tel quel n'est pas recopié dans la fiche.
  if (book.synopsis && data.synopsis.replace(/\r\n/g, '\n').trim() === found.synopsis?.[synKey(d)]?.text) delete book.synopsis;
  // Une série effacée à la main ne revient pas toute seule.
  if (!book.series && (d.auto || d.ref || old?.series)) { found.looked[bookKey(book)] = 1e9; saveFound(); }
  const dup = duplicate(book, d.id);
  if (dup && !d.id) { alreadyHere(dup, book.copies, book.isbn); return; }
  if (!keepPhoto(book.cover)) { toast(NO_ROOM); return; }
  if (old) { update(old.id, book); go(`livre/${old.id}`); toast('Fiche enregistrée.'); return; }
  if (!['lu', 'abandonne'].includes(book.status)) book.rating = 0;
  addBook(book); ui.draft = null; Object.assign(ui, { results: null, searching: '' });
  toast(`${label(book)} est ajouté.`); go(book.status === 'encours' ? '' : 'livres');
}

/** Remplace les informations de la fiche par celles d'un autre livre ; statut, note, avis et avancée restent. */
let rightHits = [];
function rightSheet() {
  rightHits = []; sheet.dataset.kind = 'right';
  openSheet(h`<div class="stack"><h2>Trouver le bon livre</h2><p class="small soft">Ton statut, ta note et ton avis sont gardés.</p>
    <form id="right" class="row" style="flex-wrap:nowrap"><input type="search" name="q" placeholder="Titre, auteur ou ISBN" aria-label="Titre, auteur ou ISBN" value="${ui.draft.isbn}" enterkeyhint="search" autocomplete="off"><button class="btn main">Chercher</button></form>
    <div id="right-hits" aria-live="polite"></div><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
async function findRight(q) {
  const el = $('#right-hits'); el.innerHTML = put(h`<p class="soft small">Recherche en cours…</p>`);
  let text = 'Aucun livre trouvé. Essaie avec le titre et l’auteur.';
  try { const isbn = validIsbn(q); rightHits = isbn ? [await byIsbn(isbn, { patient: true })].filter(Boolean) : await search(q); } catch { rightHits = []; text = 'Les catalogues ne répondent pas. Réessaie dans un moment, ou corrige la fiche à la main.'; }
  if (!el.isConnected) return;
  el.innerHTML = put(rightHits.length ? rightHits.map((b, i) => h`<button class="item" data-act="right-use" data-v="${i}">${cover(b)}<div><h3>${label(b)}</h3>
    ${b.series && b.title !== label(b) ? h`<p class="small">${b.title}</p>` : ''}<p class="small soft">${b.authors.join(', ') || 'Auteur inconnu'}</p></div></button>`) : h`<p class="small">${text}</p>`);
  learnTints();
}
function useRight(i) {
  const { title, authors, series, volume, kind, genres, pages, cover: found, isbn, check } = tidyName(rightHits[i]); const d = ui.draft;
  // L'ISBN déjà là vient du livre lui-même, sauf si un autre vient d'être tapé : un résultat de recherche peut être une autre édition.
  const typed = validIsbn($('#right').q.value);
  Object.assign(d, { title, authors, series, volume, kind, genres, pages, check, isbn: typed ? isbn : d.isbn || isbn, cover: isPhoto(d.cover) ? d.cover : found });
  delete d.ref; delete d.auto; closeSheet(); fillSeries(d);
}

// ---------- Vérification des fiches enregistrées ----------
let review = null;
async function verifyStart() {
  const run = review = { rows: [], at: 0, all: state.books.length, missed: 0 }; sheet.dataset.kind = 'verify';
  openSheet(h`<div class="stack"><h2>Vérifier mes livres</h2><p class="soft" role="status" id="verify-at">Recherche dans les catalogues…</p>
    <p class="small soft">Compte quelques minutes. Rien n’est modifié pour l’instant.</p><button class="btn quiet wide" data-act="close">Arrêter</button></div>`);
  const live = () => review === run && sheet.open && sheet.dataset.kind === 'verify';
  const step = () => { run.at += 1; const el = $('#verify-at'); if (el) el.textContent = `${run.at} sur ${run.all}`; };
  const authors = {}; // les tomes sans ISBN se retrouvent grâce à l'auteur d'un tome voisin
  const look = async (b, ask) => {
    try {
      const f = await ask(); const p = f && corrections(b, f);
      if (f?.series && f.authors.length) authors[norm(f.series)] ||= f.authors;
      if (p) run.rows.push({ id: b.id, patch: p, on: true });
      if (f && f.complete === false) run.missed += 1;
    } catch { run.missed += 1; }
    step();
  };
  const todo = state.books.filter((b) => b.isbn);
  while (live() && todo.length) { const b = todo.shift(); await look(b, () => byIsbn(b.isbn, { patient: true })); }
  for (const b of state.books.filter((x) => !x.isbn)) { if (!live()) return; await look(b, () => byTome({ ...b, authors: b.authors.length ? b.authors : authors[norm(b.series)] })); }
  if (!live()) return;
  run.rows = untangle(run.rows, state.books).filter((r) => get(r.id)).sort((x, y) => bySeries(get(x.id), get(y.id)));
  verifySheet(); sheet.scrollTop = 0;
}
const bare = (rows = []) => state.books.filter((b) => !hasCover(b) && !rows.some((r) => r.on && r.id === b.id && r.patch.cover));
function verifySheet() {
  const { rows, missed } = review; const n = rows.filter((r) => r.on).length; const left = bare(rows);
  openSheet(h`<div class="stack"><h2>${rows.length ? n2(rows.length, 'fiche à corriger', 'fiches à corriger') : 'Rien à corriger'}</h2>
    ${rows.length ? h`<p class="small soft">Décoche les fiches à laisser telles quelles. Statuts, notes, avis et photos ne changent pas.</p>
      <div>${rows.map((r, i) => { const b = get(r.id); return h`<div class="koboRow"><label><input type="checkbox" data-verify="${i}" ${r.on ? 'checked' : ''}><span><b>${b.title}</b>
        ${changes(b, r.patch, KINDS).map((c) => h`<span class="small">${c.what} : <span class="soft" style="display:inline">${c.from}</span> → ${c.to}</span>`)}</span></label></div>`; })}</div>` : ''}
    ${missed ? h`<p class="small">${n2(missed, 'livre n’a pas pu être vérifié', 'livres n’ont pas pu être vérifiés')} en entier : un catalogue n’a pas répondu. Relance la vérification plus tard.</p>` : ''}
    ${left.length ? h`<p class="small soft">Sans couverture, à chercher ou à photographier depuis leur fiche : ${left.map(label).join(' ; ')}.</p>` : ''}
    ${rows.length ? h`<button class="btn main wide" data-act="verify-apply" ${n ? '' : 'disabled'}>${n ? `Corriger ${n2(n, 'fiche')}` : 'Corriger'}</button>` : ''}
    <button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
function verifyApply() {
  const rows = review.rows.filter((r) => r.on); const before = structuredClone(state); review = null;
  for (const { id, patch } of rows) {
    const i = state.books.findIndex((b) => b.id === id);
    // `updatedAt` ne bouge pas : ce n'est pas une lecture.
    if (i >= 0) state.books[i] = cleanBook({ ...state.books[i], ...patch });
  }
  commit(); closeSheet();
  toast(`${n2(rows.length, 'fiche corrigée', 'fiches corrigées')}.`, () => { replaceState(before); commit(); render(); });
}

// ---------- Fiche : lecture ----------
function book(id) {
  const b = get(id);
  if (!b) return h`<h1>Livre introuvable</h1><p class="top"><a class="btn" href="#/livres">Voir mes livres</a></p>`;
  const dates = [b.startedAt && `Commencé le ${fdate(b.startedAt)}`, b.finishedAt && `Terminé le ${fdate(b.finishedAt)}`].filter(Boolean);
  const inSeries = b.series && b.volume != null;
  return h`<section class="hero sheetHero" ${tinted(b)}><div class="head"><button class="btn quiet" data-act="back" aria-label="Retour">${icon('back')}</button><button class="btn quiet" data-act="edit" data-v="${id}">Modifier</button></div>
    <div class="who">${coverButton(b, 'big')}<div>${b.series && b.title && b.title !== label(b) ? h`<p>${inSeries ? label(b) : b.series}</p>` : ''}
      <h1>${b.title || label(b)}</h1><p>${b.authors.join(', ')}</p>
      <p class="small">${[KINDS[b.kind], b.pages && `${b.pages} pages`].filter(Boolean).join(', ')}</p>
      ${!hasCover(b) && h`<button class="btn findCover" data-act="cover-find">Chercher une couverture</button>`}</div></div></section>
    ${loanBlock(b)}
    <section id="synopsis"></section>
    <section><h2>Statut</h2><div class="chips">${Object.entries(STATUSES).map(([k, t]) => chip('status', k, t, b.status === k))}</div>
      ${dates.map((d) => h`<p class="small soft" style="margin-top:10px">${d}</p>`)}</section>
    ${b.status === 'encours' && h`<section><div class="head"><h2>Progression</h2><span class="num soft">${progressText(b)}</span></div>
      <div class="bar"><i style="width:${progress(b)}%"></i></div>
      <div class="pair top"><button class="btn main" data-act="progress" data-v="${id}">Mettre à jour</button><button class="btn" data-act="finish" data-v="${id}">J’ai fini</button></div></section>`}
    ${timeBlock(b)}
    <section><h2>Ma note</h2>${starPicker(b.rating)}</section>
    <section><label class="f" for="review">Mon avis</label><textarea id="review" style="margin-top:6px" placeholder="Ce que tu en retiens">${b.review}</textarea></section>
    <div id="serie">${seriesBlock(b)}</div>
    <section><h2>Papier et epub</h2>${copyChips('copy', b)}</section>
    <section><button class="btn quiet danger" style="margin-left:-10px" data-act="delete" data-v="${id}">Supprimer ce livre</button></section>`;
}

// ---------- Prêts ----------
const dayMonth = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const avatar = (name) => h`<span class="avatar" aria-hidden="true">${[...name][0].toUpperCase()}</span>`;
const remindText = (l) => (!l.remind ? 'Sans rappel' : l.remind < Date.now() ? h`<span class="due">À récupérer</span>` : `Rappel le ${dayMonth(l.remind)}`);
const lentSince = (l) => `Depuis le ${dayMonth(l.at)}`;
/** Sur la fiche : à qui le livre est prêté, ou le bouton pour le prêter. */
function loanBlock(b) {
  if (!b.loan) return lendable(b) ? h`<section><button class="btn wide" data-act="lend" data-v="${b.id}">Prêter ce livre</button></section>` : '';
  const mute = b.loan.remind > Date.now() && native.notifies && !native.noticesAllowed('pret');
  return h`<section class="card"><div class="lent">${avatar(b.loan.to)}<div><h2>Chez ${b.loan.to}</h2><p class="small soft">${lentSince(b.loan)}<br>${remindText(b.loan)}</p></div></div>
    ${mute && h`<p class="small soft top">Android bloque les notifications de Lecture, le rappel ne s’affichera pas. <button class="btn quiet" style="margin-left:-10px" data-act="remind-settings">Ouvrir les réglages Android</button></p>`}
    <div class="pair top"><button class="btn main" data-act="returned" data-v="${b.id}">Rendu</button><button class="btn" data-act="lend" data-v="${b.id}">Modifier</button></div></section>`;
}
/** Dans Livres : l'entrée du carnet, tant qu'un livre est prêté. */
function loansRow() {
  const all = loansBy(state.books); if (!all.length) return '';
  const count = all.reduce((n, p) => n + p.books.length, 0); const names = all.map((p) => p.name);
  return h`<a class="loansRow" href="#/prets"><span class="avatars">${all.slice(0, 3).map((p) => avatar(p.name))}</span><span class="grow"><b>Mes prêts</b><span class="small soft">${n2(count, 'livre')} chez ${names.length > 3 ? `${names.length} personnes` : and(names)}</span></span>${icon('back')}</a>`;
}
function loansPage() {
  const all = loansBy(state.books); const count = all.reduce((n, p) => n + p.books.length, 0);
  return h`<button class="btn quiet" style="margin-left:-10px" data-act="ray-back">${icon('back')}Livres</button>
    <div class="head rayHead"><div><h1>Mes prêts</h1><p class="soft">${count ? `${n2(count, 'livre')} chez ${n2(all.length, 'personne')}` : 'Tous tes livres sont chez toi. Pour en prêter un, ouvre sa fiche.'}</p></div></div>
    ${all.map((p) => h`<section class="person"><div class="lent">${avatar(p.name)}<h2>${p.name}</h2></div>${p.books.map((b) => h`<div class="item"><a href="#/livre/${b.id}">${cover(b)}<span><b>${label(b)}</b><span class="small soft">${lentSince(b.loan)}<br>${remindText(b.loan)}</span></span></a>
      <button class="btn" data-act="returned" data-v="${b.id}" aria-label="${label(b)} est rendu">Rendu</button></div>`)}</section>`)}`;
}
/** `updatedAt` ne bouge pas : prêter n'est pas lire. */
function setLoan(id, loan) {
  const i = state.books.findIndex((b) => b.id === id); if (i < 0) return;
  state.books[i] = cleanBook({ ...state.books[i], loan }); commit();
}
const REMINDS = { 1: 'Dans 1 mois', 2: 'Dans 2 mois', date: 'Choisir une date', no: 'Jamais' };
function lendSheet(id) {
  const b = get(id); const l = b.loan; const mode = !native.notifies ? 'no' : l ? (l.remind ? 'date' : 'no') : '2';
  sheet.dataset.kind = 'lend';
  openSheet(h`<form id="lend" data-id="${id}" data-remind="${mode}" class="stack" style="gap:18px" novalidate><h2>${l ? 'Modifier le prêt' : 'Prêter'} ${label(b)}</h2>
    <div><label class="f">À qui ?<input name="to" value="${l?.to}" maxlength="60" autocomplete="off" autocapitalize="words"></label>
      ${state.people.length ? h`<div class="chips" id="lend-people" style="margin-top:10px">${state.people.slice(0, 6).map((p) => chip('lend-to', p, p, norm(p) === norm(l?.to)))}</div>` : ''}</div>
    <label class="f" style="width:180px">Prêté le<input type="date" name="at" max="${isoDay(Date.now())}" value="${isoDay(l?.at || Date.now())}"></label>
    ${native.notifies ? h`<div><p class="lab">Me le rappeler</p><div class="chips">${Object.entries(REMINDS).map(([k, t]) => chip('lend-remind', k, t, k === mode))}</div>
      <label class="f" id="lend-date" style="width:180px;margin-top:12px" ${mode === 'date' ? '' : h`hidden`}>Date du rappel<input type="date" name="remind" min="${isoDay(Date.now() + DAY)}" value="${isoDay(l?.remind || inMonths(3))}"></label></div>`
    : h`<p class="small soft">${native.isNative ? 'Pour recevoir un rappel, installe d’abord la mise à jour de l’appli, dans Réglages.' : 'Le rappel par notification existe dans l’appli Android.'}</p>`}
    <button class="btn main wide">${l ? 'Enregistrer' : 'Prêter'}</button><button type="button" class="btn quiet wide" data-act="close">Fermer</button></form>`);
}
function submitLend(el) {
  const { id } = el.dataset; const mode = el.dataset.remind; const old = get(id).loan; const to = el.to.value.trim().replace(/\s+/g, ' ');
  if (!to) { toast('Écris à qui tu le prêtes.'); el.to.focus(); return; }
  if (el.at.value > isoDay(Date.now())) { toast('La date du prêt est dans le futur.'); el.at.focus(); return; }
  const at = !el.at.value || (old && el.at.value === isoDay(old.at)) ? old?.at || Date.now() : new Date(`${el.at.value}T12:00`).getTime();
  // Sans l'appli à jour, un rappel déjà choisi est gardé tel quel.
  let remind = native.notifies ? null : old?.remind || null;
  if (mode === 'date') {
    const day = el.remind.value; const same = old?.remind && day === isoDay(old.remind);
    if (!day || (!same && day <= isoDay(Date.now()))) { toast('Choisis un jour à partir de demain.'); el.remind.focus(); return; }
    remind = same ? old.remind : new Date(`${day}T10:00`).getTime();
  } else if (REMINDS[mode] && mode !== 'no') remind = inMonths(Number(mode));
  state.people = [to, ...state.people.filter((p) => norm(p) !== norm(to))].slice(0, 12);
  setLoan(id, { to, at, remind }); if (remind && native.notifies) native.askNotify();
  closeSheet(); toast(old ? 'Prêt enregistré.' : `${label(get(id))} est chez ${to}.`);
}
function returned(id) {
  const b = get(id); const { loan } = b; setLoan(id, null); render();
  toast(`${label(b)} est de retour.`, () => { setLoan(id, loan); render(); });
}

const speed = (rate) => (rate < 10 ? dec(rate) : big(rate));
function timeBlock(b) {
  const t = bookTime(state.sessions, b);
  if (!t.count) return '';
  return h`<section><div class="head"><h2>Temps de lecture</h2><span class="num soft">${n2(t.count, 'séance')}</span></div>
    <div class="cells"><div>Temps passé<b>${duration(t.total)}</b></div>${t.rate ? h`<div>${b.unit === 'pct' ? '% par heure' : 'Pages par heure'}<b>${speed(t.rate)}</b></div>` : ''}</div>
    ${t.left ? h`<p class="top">Il te reste environ ${about(t.left)} de lecture.</p>` : ''}
    <button class="btn quiet top" style="margin-left:-10px" data-act="session-drop" data-v="${b.id}">Effacer la dernière séance</button></section>`;
}
function dropSession(id) {
  const i = state.sessions.findLastIndex((s) => s.id === id);
  if (i < 0) return;
  const [gone] = state.sessions.splice(i, 1); commit(); render();
  toast(`Séance de ${duration(gone.sec)} effacée.`, () => { state.sessions.splice(i, 0, gone); commit(); render(); });
}

// ---------- Statistiques ----------
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SVIEWS = { profil: 'Profil', gouts: 'Goûts', rythme: 'Rythme', pile: 'Pile' };
const KIND_WORD = { roman: 'roman', bd: 'BD', manga: 'manga', comic: 'comics' };
const dec = (n) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const big = (n) => Math.round(n).toLocaleString('fr-FR');
const viewSwitch = () => h`<div class="views" role="group" aria-label="Statistiques">${Object.entries(SVIEWS).map(([k, t]) => h`<button type="button" data-act="sview" data-v="${k}" aria-pressed="${ui.sview === k}">${t}</button>`)}</div>`;
const statsHead = (picker = '') => h`<div class="head"><h1>Mes stats</h1>${picker}</div>${viewSwitch()}`;
const picker = (id, options, value) => h`<select id="${id}" class="pickYear" aria-label="Période">${options.map(([v, t]) => h`<option value="${v}" ${String(v) === String(value) ? h`selected` : ''}>${t}</option>`)}</select>`;
const finishYears = () => [...new Set([new Date().getFullYear(), ...state.books.filter((b) => b.status === 'lu' && yearRead(b)).map(yearRead)])].sort((a, b) => b - a);
const swatch = (kind) => h`<i class="sw k-${kind}"></i>`;
const statsPage = () => ({ profil: profileView, gouts: tasteView, rythme: rhythmView, pile: pileView })[ui.sview]();

function profileView() {
  const p = portrait(state.books);
  const top = reviewBlock();
  if (!p) return h`${statsHead()}<p class="empty">Ton profil lecteur apparaîtra dès ton premier livre lu.</p>${allProfiles(null, true)}`;
  const says = { series: (v) => `${v} sur ${n2(p.count, 'livre')} dans une série`, pages: (v) => `${v} pages en moyenne`, note: (v) => `${dec(v)} sur 5 en moyenne` };
  const missing = ENOUGH - p.count; const [a, b, c] = p.faces;
  return h`${top}<section class="hero profile ${top ? 'under' : ''}" ${tinted(a)}>${viewSwitch()}
      <div class="fan" aria-hidden="true">${[b, a, c].map((x) => x && h`<span class="${x === a ? 'mid' : x === b ? 'left' : 'right'}">${cover(x, 'mid')}</span>`)}</div>
      <p class="kick">${p.early ? 'Premier aperçu' : 'Ton profil lecteur'}</p><h1>${p.name}</h1><p class="trend">${p.early ? 'pour l’instant' : `tendance ${KIND_WORD[p.kind]}`}</p>
      <p class="say">${p.genre ? `${n2(p.inGenre, 'livre')} sur ${p.count} en ${p.genre.toLowerCase()}, ` : `${n2(p.count, 'livre lu', 'livres lus')}, dont `}${p.inKind} en ${KIND_WORD[p.kind]}.</p>
      ${p.early && h`<div class="steps" aria-hidden="true">${Array.from({ length: ENOUGH }, (_, i) => h`<i class="${i < p.count ? 'on' : ''}"></i>`)}</div><p class="small">Encore ${n2(missing, 'livre')} et ton profil se précise.</p>`}</section>
    <section><h2>Tes habitudes</h2>${p.habits.map((x) => h`<div class="habit"><div class="ends"><span class="${x.at < 50 ? 'on' : ''}">${x.left}</span><span class="${x.at >= 50 ? 'on' : ''}">${x.right}</span></div>
      <div class="track" aria-hidden="true"><i style="left:${x.at}%"></i></div><p class="small soft">${says[x.type](x.value)}</p></div>`)}</section>
    ${p.others.length ? h`<section><h2>Tu as aussi un côté</h2><div class="ideas">${p.others.map((o) => h`<a class="idea" href="#/livre/${o.book.id}" ${tinted(o.book)}>${cover(o.book)}<span><b>${o.name}</b><span class="small">${o.genre}, ${n2(o.n, 'livre')}</span></span></a>`)}</div>
      ${p.surprise && h`<p class="small soft" style="margin-top:12px">Le genre que tu notes le mieux n’est pas celui que tu lis le plus : ${p.surprise.best.toLowerCase()} ${dec(p.surprise.note)}, ${p.surprise.top.toLowerCase()} ${dec(p.surprise.topNote)}.</p>`}</section>` : ''}
    ${noGenre(p.noGenre)}${allProfiles(p, p.early)}`;
}
const allProfiles = (p, open) => { const mine = p ? [p.genre, ...p.others.map((o) => o.genre)] : [];
  return h`<section><details ${open ? h`open` : ''}><summary>Voir les 12 profils, un par genre</summary><div class="profiles">${Object.entries(PROFILES).map(([g, name]) => h`<div class="${mine.includes(g) ? 'on' : ''}"><b>${name}</b><span>${g}</span></div>`)}</div></details></section>`; };
/** Un livre sans genre ne compte ni dans le profil ni dans les goûts : on propose de le compléter. */
const noGenre = (books) => (books.length ? h`<section><h2>${n2(books.length, 'livre')} sans genre</h2><p class="small soft">Ajoute le genre pour un profil plus juste.</p>
  ${books.slice(0, 3).map((b) => h`<button type="button" class="item" data-act="edit" data-v="${b.id}">${cover(b, 'mini')}<div><h3>${label(b)}</h3></div></button>`)}</section>` : '');

const ROWS = 6;
function tasteView() {
  const years = finishYears(); const year = ui.taste === 'tout' ? null : ui.taste; const read = readBooks(state.books, year);
  const top = statsHead(picker('taste-year', [['tout', 'Tout'], ...years.map((y) => [y, y])], ui.taste));
  if (!read.length) return h`${top}<p class="empty">Aucun livre fini ${year ? `en ${year}` : ''} pour l’instant.</p>`;
  const genres = byGenre(read); const rows = ui.by === 'auteur' ? byAuthor(read) : genres; const max = Math.max(1, ...rows.map((r) => r.n));
  const noted = genres.filter((g) => g.note).sort((a, b) => b.note - a.note || b.n - a.n); const fav = favourite(read);
  const best = read.filter((b) => b.rating >= 4).sort((a, b) => b.rating - a.rating || (b.finishedAt || 0) - (a.finishedAt || 0)).slice(0, 3);
  return h`${top}<section><div class="head"><h2>Ce que tu lis</h2><span class="small soft">${n2(read.length, 'livre lu', 'livres lus')}</span></div>
      <div class="chips">${chip('by', 'genre', 'Par genre', ui.by !== 'auteur')}${chip('by', 'auteur', 'Par auteur', ui.by === 'auteur')}</div>
      <p class="legend">${byKind(read).map((k) => h`<span>${swatch(k.name)}${KINDS[k.name]} <b class="num">${k.n}</b></span>`)}</p>
      ${rows.length ? rows.slice(0, ui.all ? 99 : ROWS).map((r) => h`<div class="split"><span>${r.name}</span><span class="segs" role="img" aria-label="${r.kinds.map((k) => `${k.n} ${KINDS[k.kind]}`).join(', ')}"><span style="width:${(r.n / max) * 86}%">${r.kinds.map((k) => h`<i class="k-${k.kind}" style="flex:${k.n}"></i>`)}</span><b class="num">${r.n}</b></span></div>`)
        : h`<p class="soft">${ui.by === 'auteur' ? 'Aucun auteur renseigné.' : 'Aucun de ces livres n’a de genre.'}</p>`}
      ${rows.length > ROWS && h`<button class="btn quiet" data-act="all-rows">${ui.all ? 'Réduire' : `Voir les ${rows.length}`}</button>`}</section>
    ${noted.length ? h`<section><div class="head"><h2>Ce que tu aimes le plus</h2><span class="small soft">note moyenne</span></div>${noted.slice(0, ROWS).map((g) => h`<div class="split notes"><span>${g.name}</span><span class="bar" aria-hidden="true"><i style="width:${g.note * 20}%"></i></span><b class="num">${dec(g.note)}</b></div>`)}</section>` : ''}
    ${fav && h`<section><h2>Ton auteur préféré</h2><div class="fav" ${tinted(fav.books[0])}><div class="pile2">${fav.books.slice(0, 3).map((b) => cover(b))}</div><div><b>${fav.name}</b><p>${n2(fav.n, 'livre')}, ${dec(fav.note)} de moyenne</p></div></div></section>`}
    ${best.length ? h`<section><h2>Tes préférés</h2>${best.map(line)}</section>` : ''}${noGenre(read.filter((b) => !b.genres.length))}`;
}

function rhythmView() {
  const r = rhythm(state.books, ui.year); const goal = state.goals[ui.year]; const m = ui.month;
  const byPages = r.months.some((x) => x.pages); const val = (x) => (byPages ? x.pages : x.books.length); const max = Math.max(1, ...r.months.map(val));
  const hours = yearTime(state.sessions, state.books, ui.year);
  const says = (x) => (byPages ? `${big(x.pages)} pages` : n2(x.books.length, 'livre'));
  return h`${statsHead(picker('year', finishYears().map((y) => [y, y]), ui.year))}
    <div class="figs"><div><b>${r.count}</b><span class="small soft">${r.count > 1 ? 'livres' : 'livre'}${goal ? ` sur ${goal}` : ''}</span></div><div><b>${big(r.pages)}</b><span class="small soft">pages</span></div>
      ${r.perDay ? h`<div><b>${big(r.perDay)}</b><span class="small soft">pages par jour</span></div>` : ''}</div>
    ${r.count && ui.year <= (reviewYear() ?? new Date().getFullYear() - 1) ? h`<a class="btn top" href="#/bilan/${ui.year}">Voir mon bilan ${ui.year}</a>` : ''}
    ${r.count && !r.months.some((x) => x.books.length) ? h`<p class="soft top">Ces livres n’ont pas de date de fin : ils comptent dans l’année, pas dans un mois.</p>` : r.count ? h`<section><h2>${byPages ? 'Pages' : 'Livres'} par mois</h2>
      <div class="months">${r.months.map((x, i) => h`<button type="button" data-act="month" data-v="${i}" aria-pressed="${m === i}" aria-label="${MONTHS[i]} : ${says(x)}">
        <span class="plot">${val(x) > 0 && (m == null ? val(x) === max : m === i) ? h`<span class="num">${big(val(x))}</span>` : ''}${val(x) > 0 && h`<i class="${m == null ? (val(x) === max ? '' : 'dim') : m === i ? '' : 'dim'}" style="height:${(val(x) / max) * 82}%"></i>`}</span><span>${MONTHS[i][0].toUpperCase()}</span></button>`)}</div>
      <p class="small soft" style="margin-top:8px" aria-live="polite">${m == null ? `Touche un mois pour voir ses livres.${byPages ? ' Les pages comptent le mois où le livre est fini.' : ''}` : `${MONTHS[m][0].toUpperCase()}${MONTHS[m].slice(1)} : ${r.months[m].books.length ? r.months[m].books.map(label).join(' ; ') : 'aucun livre fini'}.`}</p></section>` : h`<p class="empty">Aucun livre fini en ${ui.year} pour l’instant.</p>`}
    ${hours.count ? h`<section><h2>Temps de lecture</h2><div class="cells"><div>${n2(hours.count, 'séance')}<b>${duration(hours.total)}</b></div>${hours.rate ? h`<div>Pages par heure<b>${speed(hours.rate)}</b></div>` : ''}</div></section>` : ''}
    ${calendarBlock()}
    ${r.durations.length ? h`<section><h2>Temps pour finir</h2><div class="cells">${r.durations.map((d) => h`<div>${swatch(d.kind)}${KINDS[d.kind]}<b>${n2(d.days, 'jour')}</b></div>`)}</div></section>` : ''}
    ${r.biggest && h`<section><h2>Tes records</h2><div class="records">${record(r.biggest, 'Le plus gros', `${r.biggest.pages} pages`)}${r.fastest && record(r.fastest.book, 'Le plus dévoré', `${r.fastest.speed} pages par jour`)}</div></section>`}
    <section><div class="head"><h2>Objectif ${ui.year}</h2>${goal && h`<span class="num">${r.count} sur ${goal}</span>`}</div>
      ${goal && h`<div class="bar" style="margin-bottom:14px"><i style="width:${Math.min(100, (r.count / goal) * 100)}%"></i></div>`}
      <form id="goal" class="row"><input class="short" name="goal" inputmode="numeric" value="${goal}" aria-label="Nombre de livres à lire" placeholder="12"><span class="grow soft">livres dans l’année</span><button class="btn">${goal ? 'Changer' : 'Fixer'}</button></form></section>`;
}
const record = (b, title, text) => h`<a href="#/livre/${b.id}">${cover(b)}<span><span class="small soft">${title}</span><b>${label(b)}</b><span class="small soft">${text}</span></span></a>`;
/** Le mois affiché, décalé de `ui.cal` mois ; toucher un jour passé le corrige. */
function calendarBlock() {
  const now = new Date(); const first = new Date(now.getFullYear(), now.getMonth() + ui.cal, 1); const y = first.getFullYear(); const mo = first.getMonth();
  const { ends, all } = readingCalendar(state.days, state.books); const run = streak(all); const today = dayKey(now);
  const cells = Array.from({ length: new Date(y, mo + 1, 0).getDate() }, (_, i) => dayKey(new Date(y, mo, i + 1)));
  return h`<section><div class="head"><h2>Jours de lecture</h2><span class="small soft">${run > 1 ? `${run} jours d’affilée` : n2(cells.filter((k) => all.has(k)).length, 'jour')}</span></div>
    <div class="calNav"><button type="button" data-act="cal" data-v="-1" aria-label="Mois précédent">${icon('back')}</button><b>${MONTHS[mo]} ${y}</b><button type="button" class="fwd" data-act="cal" data-v="1" aria-label="Mois suivant" ${ui.cal >= 0 ? h`disabled` : ''}>${icon('back')}</button></div>
    <div class="cal">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h`<span class="small soft" aria-hidden="true">${d}</span>`)}${cells.map((k, i) => h`<button type="button" data-act="read-day" data-v="${k}" aria-pressed="${all.has(k)}" aria-label="${i + 1} ${MONTHS[mo]}${ends.has(k) ? ', livre fini' : ''}" ${k > today || ends.has(k) ? h`disabled` : ''} ${i ? '' : h`style="grid-column:${((first.getDay() + 6) % 7) + 1}"`}>${i + 1}</button>`)}</div>
    <p class="small soft" style="margin-top:10px">Un jour s’allume quand tu avances dans un livre. Touche un jour pour le corriger.</p></section>`;
}

const howLong = (d) => (d < 14 ? n2(d, 'jour') : d < 60 ? `${Math.round(d / 7)} semaines` : d < 700 ? `${(d / 30.4).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mois` : `${(d / 365).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ans`);
function pileView() {
  const p = pile(state.books); const s = seriesProgress(state.books, state.totals, found.series); const shown = p.list.slice(0, 12);
  const facts = [p.toBuy && `${p.toBuy} à acheter`, p.unknown && `${p.unknown} sans nombre de pages`].filter(Boolean).join(', ');
  const then = ({ current, next: n }) => (current ? `Tome ${current.volume} en cours` : !n.known ? `Il te manque le tome ${n.item.volume}` : n.item.owned ? `Le tome ${n.item.volume} est dans ta pile` : `Le tome ${n.item.volume} est à acheter`);
  return h`${statsHead()}<section><h2>Ta pile à lire</h2>${p.list.length ? h`<div class="pileCard" ${tinted(p.list[0])}><b class="hugeNum">${p.days ? howLong(p.days) : n2(p.list.length, 'livre')}</b>
      <p>${p.days ? `C’est le temps qu’il te faut pour ${p.list.length > 1 ? `tes ${p.list.length} livres` : 'ton livre'} en attente (${big(p.pages)} pages), à ton rythme de ces douze derniers mois.` : `${p.pages ? `${big(p.pages)} pages t’attendent. ` : ''}Le temps nécessaire s’affichera quand ton rythme sera connu, après environ deux semaines de lecture.`}</p>
      <div class="wall">${shown.map((b) => h`<a href="#/livre/${b.id}" aria-label="${label(b)}">${cover(b, 'fill')}</a>`)}</div>${p.list.length > shown.length || facts ? h`<p class="small">${[p.list.length > shown.length && `Et ${n2(p.list.length - shown.length, 'autre')}`, facts].filter(Boolean).join(', ')}.</p>` : ''}</div>` : h`<p class="soft">Ta pile est vide.</p><a class="btn top" href="#/ajouter">Ajouter un livre</a>`}</section>
    ${p.oldest && h`<section><h2>Attend depuis le plus longtemps</h2><a class="item" href="#/livre/${p.oldest.id}">${cover(p.oldest)}<div><h3>${label(p.oldest)}</h3><p class="small soft">Dans ta pile depuis ${howLong(Math.floor((Date.now() - p.oldest.addedAt) / DAY))}</p></div></a></section>`}
    ${s.open.length || s.finished ? h`<section><div class="head"><h2>Tes séries</h2><span class="small soft">${[s.open.length && `${s.open.length} en cours`, s.finished && n2(s.finished, 'finie')].filter(Boolean).join(', ')}</span></div>
      ${s.open.map((x) => h`<a class="item" href="#/livre/${x.book.id}">${cover(x.book, 'thumb')}<div><div class="head" style="margin:0"><h3>${x.name}</h3><span class="small num">${x.total ? `${x.done} sur ${x.total}` : x.done ? n2(x.done, 'lu') : ''}</span></div>
        ${x.total ? h`<div class="tomes" aria-hidden="true">${x.total <= 24 ? Array.from({ length: x.total }, (_, i) => h`<i class="${i < x.done ? 'on' : ''}"></i>`) : h`<span class="bar"><i style="width:${(x.done / x.total) * 100}%"></i></span>`}</div>` : ''}<p class="small soft">${then(x)}</p></div></a>`)}</section>` : ''}`;
}

// ---------- Bilan de l'année ----------
const APK = 'https://idko34.github.io/suivi-lecture/lecture.apk';
/** En décembre et en janvier, en haut du profil : le bilan, et la question pour les livres lus sans date. */
function reviewBlock() {
  const year = reviewYear(); const r = year && yearReview(state.books, year); const ask = year ? undated(state.books) : [];
  if (!r && !ask.length) return '';
  const star = r && (r.loved[0] || r.books.at(-1));
  return h`<h1>Mes stats</h1>
    ${r && h`<div class="yearCard" ${tinted(star)}><div><h2>Ton bilan ${year}</h2><p>${n2(r.count, 'livre')}, ${r.loved.length > 1 ? 'tes coups de cœur' : r.loved.length ? 'ton coup de cœur' : 'tes pages'} et ton profil en une image.</p>
      <a class="btn main" href="#/bilan/${year}">Voir mon bilan</a></div>${cover(star, 'mid')}</div>`}
    ${ask.length ? h`<section class="ask"><h2>Lus en ${year} ?</h2><p class="small soft">${ask.length > 1 ? 'Ces livres n’ont' : 'Ce livre n’a'} pas de date de fin. Ta réponse suffit pour ${ask.length > 1 ? 'les' : 'le'} compter dans le bilan.</p>
      ${ask.slice(0, 3).map((b) => h`<div class="item">${cover(b, 'thumb')}<div><h3>${label(b)}</h3><p class="small soft">${b.authors[0]}</p></div>
        <span class="yesNo"><button type="button" class="btn" data-act="read-in" data-v="${b.id}" data-yes="1" aria-label="Oui, ${label(b)} lu en ${year}">Oui</button><button type="button" class="btn" data-act="read-in" data-v="${b.id}" aria-label="Non, ${label(b)} lu une autre année">Non</button></span></div>`)}
      ${ask.length > 1 && h`<div class="row">${ask.length > 3 && h`<span class="small soft grow">Encore ${n2(ask.length - 3, 'autre')} ensuite</span>`}<button type="button" class="btn quiet" data-act="read-none">Aucun en ${year}</button></div>`}</section>` : ''}`;
}
/** Note l'année de lecture de livres sans date ; 0 veut dire « une autre année ». */
function answerYear(ids, year) {
  const set = (value) => { state.books = state.books.map((b) => { if (!ids.includes(b.id)) return b; const { readYear, ...rest } = b; return value == null ? rest : { ...rest, readYear: value }; }); commit(); render(); };
  const at = scrollY; set(year); scrollTo(0, at); $('[data-act="read-in"]')?.focus({ preventScroll: true });
  toast(ids.length > 1 ? 'C’est noté.' : year ? `${label(get(ids[0]))} compte en ${year}.` : `${label(get(ids[0]))} reste hors du bilan.`, () => set(null));
}

let tale = null; // le bilan affiché : { year, step, steps, book, review, wall }
const whoOf = (p) => `${p.name}, ${p.early ? 'pour l’instant' : `tendance ${KIND_WORD[p.kind]}`}`;
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} et ${list.at(-1)}` : list[0]);
const shortName = (b) => b.series || b.title;
const fanOf = (list) => { const [a, b, c] = list; return h`<div class="fan" aria-hidden="true">${[b, a, c].map((x) => x && h`<span class="${x === a ? 'mid' : x === b ? 'left' : 'right'}">${cover(x, 'mid')}</span>`)}</div>`; };
function storySteps(r) {
  const p = r.portrait; const star = r.loved[0]; const recent = [...r.books].reverse(); const top = r.months && Math.max(...r.months);
  const opening = recent.find((b) => b !== star) || recent[0]; const others = recent.filter((b) => b !== opening);
  return [
    { book: opening, html: () => h`<p class="kick">En ${r.year}, tu as lu</p><h1 class="count">${r.count}</h1><p class="huge">${r.count > 1 ? 'livres' : 'livre'}</p>${fanOf([opening, ...others])}` },
    r.pages && { book: r.biggest, html: () => h`<h1 class="pages">${big(r.pages)}</h1><p class="huge">${r.pages > 1 ? 'pages tournées' : 'page tournée'}</p>
      ${r.months && h`<p class="say">Ton plus gros mois est ${MONTHS[r.topMonth]}, avec ${big(top)} pages.</p>
        <div class="yearBars" aria-hidden="true">${r.months.map((v, i) => h`<span><i class="${i === r.topMonth ? 'on' : ''}" style="height:${(v / top) * 100}%"></i><b>${MONTHS[i][0].toUpperCase()}</b></span>`)}</div>`}
      <div class="alsoLoved">${cover(r.biggest, 'thumb')}<span><span class="small">Ton plus gros livre</span><b>${label(r.biggest)}, ${big(r.biggest.pages)} pages</b></span></div>
      ${r.unpaged ? h`<p class="small">Sans compter ${n2(r.unpaged, 'livre')} au nombre de pages inconnu.</p>` : ''}` },
    star && { book: star, mid: true, html: () => h`<p class="kick">Ton coup de cœur</p>${cover(star, 'big')}<h1>${label(star)}</h1>${starsOf(star.rating)}
      ${r.loved.length > 1 && h`<div class="alsoLoved">${r.loved.slice(1).map((b) => cover(b, 'thumb'))}<span><span class="small">Tu as aussi adoré</span><b>${and(r.loved.slice(1).map(shortName))}</b></span></div>`}` },
    { book: p.faces[0], mid: true, html: () => h`${fanOf(p.faces)}<p class="kick">Cette année, tu étais</p><h1 class="who">${p.name}</h1><p class="trend">${p.early ? 'pour l’instant' : `tendance ${KIND_WORD[p.kind]}`}</p>
      <p class="say">${p.count === 1 ? 'Avec un seul livre, c’est un premier indice' : p.genre ? `${n2(p.inGenre, 'livre')} sur ${p.count} en ${p.genre.toLowerCase()}` : `${n2(p.inKind, 'livre')} sur ${p.count} en ${KIND_WORD[p.kind]}`}${p.count > 1 && p.habits[0].value ? `, et ${p.habits[0].value} dans une série` : ''}.</p>` },
    { book: null, html: () => h`<div class="wallShot" id="wall">${wallShot()}</div>` },
  ].filter(Boolean);
}
function story(year) {
  const review = yearReview(state.books, year);
  if (!review) { tale = null; return h`<div class="row"><button class="btn quiet" style="margin-left:-10px" data-act="back" aria-label="Retour">${icon('back')}</button><h1>Bilan ${year || ''}</h1></div><p class="empty">Aucun livre compté cette année-là.</p>`; }
  const step = tale?.year === year ? tale.step : 0; const steps = storySteps(review);
  tale = { year, review, steps, step: Math.min(step, steps.length - 1), wall: tale?.year === year ? tale.wall : null };
  if (!tale.wall) { toastEl.textContent = ''; paintWall(tale); }
  const at = steps[tale.step]; const end = tale.step === steps.length - 1; tale.book = at.book;
  return h`<div class="story ${at.mid ? 'centred' : ''} ${end ? 'end' : ''}" ${at.book ? tinted(at.book) : ''}>
    <div class="progress" role="img" aria-label="Écran ${tale.step + 1} sur ${steps.length}">${steps.map((_, i) => h`<i class="${i <= tale.step ? 'on' : ''}"></i>`)}</div>
    <button type="button" class="closeStory" data-act="story" data-v="close" aria-label="Fermer le bilan">${icon('close')}</button>
    <div class="storyBody">${at.html()}</div>
    ${end ? h`<div class="storyFoot" id="wall-actions">${wallActions()}</div>` : h`<div class="storyFoot steps2">${tale.step ? h`<button type="button" class="btn" data-act="story" data-v="-1">Retour</button>` : h`<span></span>`}<button type="button" class="btn next" data-act="story" data-v="1">Suite</button></div>`}</div>`;
}
function storyTo(step) {
  if (!tale || step < 0 || step >= tale.steps.length) return;
  tale.step = step; render(); $('.storyFoot .next, .storyFoot .btn', view)?.focus({ preventScroll: true });
}
const leaveStory = () => { if (history.length > 1) history.back(); else go('stats'); };

const wallShot = () => { const w = tale?.wall; return w?.url ? h`<img src="${w.url}" alt="Ton année ${tale.year} : ${tale.review.books.map(label).join(', ')}">` : h`<p class="soft">${w?.failed ? 'L’image n’a pas pu être créée.' : 'Création de l’image…'}</p>`; };
function wallActions() {
  const w = tale.wall; const again = h`<button type="button" class="btn quiet wide" data-act="story-again">Revoir depuis le début</button>`;
  if (native.isNative && !native.sendsImage) return h`<p class="small soft">Pour partager ou enregistrer l’image, installe la nouvelle version de l’appli. Tes livres restent en place.</p><button type="button" class="btn main wide" data-act="app-update">Télécharger la mise à jour</button>${again}`;
  const off = w?.file ? '' : h`disabled`; const share = native.isNative || !!(w?.file && navigator.canShare?.({ files: [w.file] }));
  return h`${w?.missing ? h`<p class="small soft">${w.missing > 1 ? `${w.missing} couvertures n’ont pas pu être chargées : leur titre les remplace.` : 'Une couverture n’a pas pu être chargée : son titre la remplace.'}</p>` : ''}
    <div class="${share ? 'pair' : ''}">${share && h`<button type="button" class="btn main wide" data-act="wall-share" ${off}>Partager</button>`}<button type="button" class="btn wide ${share ? '' : 'main'}" data-act="wall-save" ${off}>Enregistrer</button></div>${again}`;
}
/** Une image que la page a le droit de recopier, ou null : photo du téléphone, Open Library, ou Google par l'appli Android. */
async function readablePicture(b) {
  const open = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i.width < 10 ? null : i; };
  const online = async (url) => {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', signal: AbortSignal.timeout(20000) });
    const bmp = res.ok ? await createImageBitmap(await res.blob()) : null; return bmp && bmp.width >= 10 ? bmp : null;
  };
  if (!b.cover) return null;
  if (isPhoto(b.cover)) return photoSrc(b.cover) ? open(photoSrc(b.cover)) : null;
  if (!unreadable(b.cover)) {
    try { const got = await online(b.cover.replace(/(covers\.openlibrary\.org.*)-M\.jpg$/, '$1-L.jpg')); if (got) return got; } catch { /* l'appli Android peut encore y arriver */ }
  }
  const data = await native.fetchImage(b.cover);
  if (data) return open(data);
  return unreadable(b.cover) && b.isbn ? online(`https://covers.openlibrary.org/b/isbn/${b.isbn}-L.jpg?default=false`) : null;
}
/** Prépare l'image dès l'ouverture : un partage doit suivre le toucher sans attendre. */
async function paintWall(t) {
  const w = t.wall = {}; const { review: r } = t;
  const texts = { count: n2(r.count, 'livre'), pages: r.pages ? `${big(r.pages)} ${r.pages > 1 ? 'pages' : 'page'}` : '', who: whoOf(r.portrait),
    loved: r.loved.length ? `${r.loved.length > 1 ? 'Coups' : 'Coup'} de cœur : ${and(r.loved.map(shortName))}` : '' };
  try {
    const { canvas, missing } = await drawWall(r, texts, readablePicture, (b) => tint(b.cover, tintName(b)).spine);
    const blob = await new Promise((ok, ko) => { canvas.toBlob((x) => (x ? ok(x) : ko(new Error('image'))), 'image/jpeg', 0.93); });
    Object.assign(w, { missing, file: new File([blob], `lecture-${r.year}.jpg`, { type: 'image/jpeg' }), url: URL.createObjectURL(blob) });
  } catch { w.failed = true; }
  if (tale?.wall !== w) { if (w.url) URL.revokeObjectURL(w.url); return; }
  if ($('#wall')) { $('#wall').innerHTML = put(wallShot()); $('#wall-actions').innerHTML = put(wallActions()); }
}
async function sendWall(share) {
  const file = tale?.wall?.file; if (!file) return;
  if (native.isNative) {
    const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(file); });
    native.sendImage(file.name, data.slice(data.indexOf(',') + 1), share); return;
  }
  if (share) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') toast('Le partage n’a pas marché. Enregistre l’image, puis envoie-la.'); } return; }
  const a = document.createElement('a'); a.href = tale.wall.url; a.download = file.name; document.body.append(a); a.click(); a.remove(); toast('Image enregistrée dans tes téléchargements.');
}
// Glisser le doigt passe d'un écran à l'autre.
let storySwipe = null;
view.addEventListener('touchstart', (e) => { storySwipe = tale && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
view.addEventListener('touchend', (e) => {
  if (!storySwipe || !tale) return;
  const dx = e.changedTouches[0].clientX - storySwipe[0]; const dy = e.changedTouches[0].clientY - storySwipe[1]; storySwipe = null;
  if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return;
  e.preventDefault(); storyTo(tale.step - Math.sign(dx));
});

// ---------- Réglages ----------
const WEEK = [[1, 'Lun'], [2, 'Mar'], [3, 'Mer'], [4, 'Jeu'], [5, 'Ven'], [6, 'Sam'], [0, 'Dim']];
/** Une vraie notification dans l'appli Android récente ; ailleurs, l'agenda. */
function reminderBlock() {
  const r = state.reminder; const on = native.reminds && native.reminderState();
  const when = h`<div class="chips top">${WEEK.map(([d, t]) => chip('day', d, t, r.days.includes(d)))}</div>
      <label class="f top" style="width:140px">Heure<input type="time" id="time" value="${r.time}"></label>`;
  if (!native.reminds) {
    return h`<p class="soft small">Le rappel passe par ton agenda, qui sonne même quand l’appli est fermée. Rien n’y est ajouté sans ton accord.</p>${when}
      <div class="row top"><button class="btn" data-act="cal-google">Google Agenda</button><button class="btn" data-act="cal-ics">Autre agenda</button></div>
      ${native.isNative && h`<p class="soft small top">La nouvelle version de l’appli envoie elle-même une notification, sans agenda. Tes livres restent en place.</p><button class="btn top" data-act="app-update">Télécharger la mise à jour</button>`}`;
  }
  if (on === 'off') return h`<p class="soft small">Une notification avec ton livre en cours, même quand l’appli est fermée. Touche-la pour ouvrir le livre.</p>${when}<button class="btn main top" data-act="remind-on">Activer les notifications</button>`;
  if (on === 'blocked') return h`<p class="soft small">Android bloque les notifications de Lecture. Autorise-les pour recevoir le rappel.</p>${when}<div class="row top"><button class="btn main" data-act="remind-settings">Ouvrir les réglages Android</button><button class="btn" data-act="remind-off">Désactiver</button></div>`;
  return h`<p class="soft small">${r.days.length ? 'Notifications activées. Touche celle que tu reçois pour ouvrir ton livre.' : 'Choisis au moins un jour pour recevoir le rappel.'}</p>${when}<div class="row top"><button class="btn" data-act="remind-try">Voir un exemple</button><button class="btn" data-act="remind-off">Désactiver</button></div>`;
}
function newsSettings() {
  if (!state.alerts) return h`<p class="soft small">Une notification le matin où un nouveau tome d’une de tes séries sort.</p><button class="btn main top" data-act="news-on">Activer les alertes</button>`;
  const n = watched(state, found.series, aboutSeries).length; const { at, error } = releases;
  const off = h`<button class="btn" data-act="news-off">Désactiver</button>`;
  if (!native.noticesAllowed('sortie')) return h`<p class="soft small">Android bloque les notifications de Lecture. Les nouveaux tomes restent visibles sur l’accueil.</p><div class="row top"><button class="btn main" data-act="news-on">Autoriser</button><button class="btn" data-act="remind-settings">Réglages Android</button>${off}</div>`;
  const last = !n ? 'Ajoute un tome d’une série pour la suivre.' : error ? 'La BnF n’a pas répondu à la dernière recherche. L’appli réessaiera.' : at ? `Dernière recherche le ${fdate(at)}.` : 'La première recherche se fera dès que possible.';
  return h`<p class="soft small">Une notification le matin de la sortie. ${n ? `${n2(n, 'série suivie', 'séries suivies')}. ` : ''}${last}</p>
    <p class="soft small top">Certains éditeurs n’annoncent pas leurs dates : leurs tomes sont alors signalés une à deux semaines après la sortie. Pour couper une série, ouvre-la puis touche «\u00a0Gérer\u00a0».</p><div class="row top">${off}</div>`;
}
/** Les états de `ui.update` : '', look, none, site, apk, load, offline, failed. */
function updateBlock() {
  const u = ui.update; const busy = u === 'look' || u === 'load';
  const text = {
    look: 'Recherche en cours…', none: 'Tout est à jour.', site: 'Une nouvelle version est prête. Tes livres restent en place.', load: 'Installation en cours…',
    apk: 'Une nouvelle version de l’appli Android est à installer par-dessus l’ancienne. Tes livres restent en place.',
    offline: 'Impossible de vérifier. Regarde ta connexion, puis réessaie.', failed: 'La mise à jour n’a pas pu être téléchargée. Regarde ta connexion, puis réessaie.',
  }[u];
  const [act, name] = u === 'site' || u === 'load' || u === 'failed' ? ['update-install', 'Mettre à jour'] : u === 'apk' ? ['app-update', 'Télécharger la mise à jour'] : ['update-check', 'Vérifier les mises à jour'];
  return h`<p class="soft small">Version du ${fdate(`${version.DATE}T12:00`)}${native.isNative && `, appli Android ${native.version()}`}.</p><p class="small top" role="status">${text}</p>
    <button class="btn top ${act !== 'update-check' && 'main'}" data-act="${act}" ${busy && 'disabled'}>${name}</button>`;
}
function showUpdate(u) { ui.update = u; const el = $('#update'); if (el) el.innerHTML = put(updateBlock()); }
async function checkUpdate() {
  showUpdate('look');
  try {
    const { site, apk } = await version.online();
    showUpdate(site > version.SITE ? 'site' : native.isNative && version.newer(apk, native.version()) ? 'apk' : 'none');
  } catch { showUpdate('offline'); }
}
async function installUpdate() {
  showUpdate('load');
  try { await version.install(); location.reload(); } catch { showUpdate('failed'); }
}
const CLOUDS = { 'com.google.android.apps.docs.storage': 'Google Drive' };
const ftime = (t) => `${fdate(t)} à ${new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
function backupBlock() {
  const auto = native.backsUp && native.backupState(); const where = auto && (CLOUDS[auto.where] || 'ton espace en ligne');
  const byHand = (main) => h`<div class="row top"><button class="btn ${main && 'main'}" data-act="export">Enregistrer une sauvegarde</button><button class="btn" data-act="import">Reprendre une sauvegarde</button></div>`;
  if (!auto?.on) {
    return h`<p class="soft small">Tes livres sont seulement sur ce téléphone. ${state.lastExport ? `Dernière sauvegarde le ${fdate(state.lastExport)}.` : 'Aucune sauvegarde pour l’instant.'}</p>
      ${auto && state.books.length ? h`<button class="btn main top" data-act="backup-help">Activer la sauvegarde automatique</button>` : ''}
      ${native.isNative && !auto && h`<p class="soft small top">La nouvelle version de l’appli sauvegarde toute seule dans Google Drive. Tes livres restent en place.</p><button class="btn top" data-act="app-update">Télécharger la mise à jour</button>`}${byHand(!auto)}`;
  }
  const lost = auto.error === 'introuvable';
  const text = ui.backingUp ? 'Envoi en cours…' : lost ? 'Le fichier de sauvegarde n’est plus accessible. Réessaie, ou choisis un nouveau fichier.'
    : auto.error ? 'Le dernier envoi n’a pas marché. L’appli réessaiera toute seule.' : auto.waiting ? 'Les derniers changements partiront dès qu’il y aura du réseau.' : 'Tout est sauvegardé.';
  return h`<p class="soft small">Sauvegarde automatique activée, dans ${where}. ${auto.at ? `Dernier envoi le ${ftime(auto.at)}.` : 'Rien n’a encore été envoyé.'}</p><p class="small top" role="status">${text}</p>
    <div class="row top"><button class="btn ${!lost && 'main'}" data-act="backup-now" ${ui.backingUp && 'disabled'}>Sauvegarder maintenant</button>${lost && h`<button class="btn main" data-act="backup-help">Choisir un nouveau fichier</button>`}<button class="btn" data-act="backup-stop">Désactiver</button></div>${byHand(false)}`;
}
const BACKUP_REFUSED = {
  telephone: 'Ce dossier est sur le téléphone : la sauvegarde serait perdue avec lui. Choisis Drive dans le menu ☰.',
  refus: 'Cet emplacement ne permet pas la sauvegarde automatique. Choisis plutôt Drive.',
};
function backupHelp(error = '') {
  sheet.dataset.kind = 'backup';
  openSheet(h`<div class="stack"><h2>Sauvegarde automatique</h2>${error && h`<p role="alert">${error}</p>`}
    <p class="soft">Après chaque changement, tes livres, notes, avis et photos de couverture sont copiés dans un fichier de ton Google Drive.</p>
    <ol class="steps"><li>Touche le bouton ci-dessous.</li><li>Dans la fenêtre qui s’ouvre, touche le menu ☰ et choisis <b>Drive</b>.</li><li>Choisis un dossier, puis touche <b>Enregistrer</b>.</li></ol>
    <button class="btn main wide" data-act="backup-choose">Choisir où sauvegarder</button><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
/** Réponse de l'appli Android, après le choix du fichier ou un envoi : la raison d'un refus, ou ''. */
window.lectureBackup = (refused) => {
  ui.backingUp = false;
  if (refused) { backupHelp(BACKUP_REFUSED[refused]); return; }
  const { error } = native.backupState();
  if (sheet.open && sheet.dataset.kind === 'backup') closeSheet(); else if (route().name === 'reglages' && !sheet.open) render();
  toast(error ? 'La sauvegarde n’a pas pu être envoyée. L’appli réessaiera.' : 'Tes livres sont sauvegardés.');
};
function backupNow() {
  if (!navigator.onLine) { toast('Pas de réseau : l’envoi se fera tout seul avec une connexion.'); return; }
  ui.backingUp = true; backup(); native.backupNow(); render();
}

function settings() {
  return h`<h1>Réglages</h1>
    <section><h2>Rappel de lecture</h2>${reminderBlock()}</section>
    ${native.watches && h`<section><h2>Nouveaux tomes</h2>${newsSettings()}</section>`}
    ${native.isNative && h`<section><h2>Widget</h2><p class="soft small">Il montre le livre en cours sur l’écran d’accueil et permet d’avancer sans ouvrir l’appli.${native.timesReading && ' « Lire » lance le minuteur, qui calcule ta vitesse de lecture.'}</p><button class="btn top" data-act="pin-widget">Poser le widget</button></section>`}
    <section><h2>Kobo</h2><p class="soft small">Reprend la progression de ta liseuse. Rien n’est modifié dessus.</p><button class="btn top" data-act="kobo">Importer ma Kobo</button>
      ${native.isNative && h`<p class="soft small" style="margin-top:20px">Envoie tes epub du téléphone à la liseuse par le wifi, sans câble.</p>${native.sendsBooks ? h`<button class="btn top" data-act="send">Envoyer un epub</button>`
        : h`<p class="soft small top">Il faut d’abord la nouvelle version de l’appli. Tes livres restent en place.</p><button class="btn top" data-act="app-update">Télécharger la mise à jour</button>`}`}</section>
    ${state.books.length ? h`<section><h2>Vérifier mes livres</h2><p class="soft small">Compare tes fiches aux catalogues : titres, séries, auteurs, pages et couvertures. Tu choisis ensuite quoi corriger.</p><button class="btn top" data-act="verify">Vérifier mes livres</button></section>` : ''}
    <section><h2>Sauvegarde</h2>${backupBlock()}</section>
    ${Object.keys(state.dismissed).length ? h`<section><h2>Conseils écartés</h2><p class="soft small">Un livre écarté revient au bout de 30 jours.</p><button class="btn top" data-act="undismiss">Tout proposer à nouveau</button></section>` : ''}
    <section><h2>Mises à jour</h2><div id="update">${updateBlock()}</div></section>
    <section><p class="small soft">${n2(state.books.length, 'livre')} sur ce téléphone. Infos des livres : BnF, Open Library et Google Books.</p></section>`;
}

// ---------- Panneaux ----------
let stopScan = null;
function openSheet(html) { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); }
const closeSheet = () => sheet.close();
sheet.addEventListener('close', () => { stopScan?.(); stopScan = null; if (sheet.dataset.kind === 'send') native.stopSend(); sheet.innerHTML = ''; sheet.dataset.kind = ''; render(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

function progressSheet(id) {
  const b = get(id); const pct = b.unit === 'pct';
  openSheet(h`<form id="progress" data-id="${id}" class="stack"><h2>${label(b)}</h2>
    <div class="chips">${chip('unit', 'pages', 'En pages', !pct)}${chip('unit', 'pct', 'En %', pct)}</div>
    ${pct ? h`<label class="f">Pourcentage lu<input name="pct" inputmode="numeric" value="${b.pct}"></label>`
      : h`<div class="two"><label class="f">Page atteinte<input name="page" inputmode="numeric" value="${b.page || ''}"></label><label class="f">Pages en tout<input name="pages" inputmode="numeric" value="${b.pages}"></label></div>`}
    <button class="btn main wide">Enregistrer</button><button type="button" class="btn quiet wide" data-act="close">Fermer</button></form>`);
}
/** Enregistre une avancée, et le jour de lecture qui va avec. */
function noteReading(id, patch) {
  const b = get(id); if ((patch.pct ?? 0) > b.pct || (patch.page ?? 0) > (b.page || 0)) markDay(state.days);
  update(id, patch);
}
function submitProgress(el) {
  const id = el.dataset.id; const d = Object.fromEntries(new FormData(el));
  const val = (v) => (/^\s*\d+([.,]\d+)?\s*$/.test(v || '') ? Math.round(Number(v.replace(',', '.'))) : null);
  let done;
  if ('pct' in d) {
    const pct = val(d.pct);
    if (pct == null || pct > 100) { toast('Entre un nombre de 0 à 100.'); return; }
    noteReading(id, { pct }); done = pct === 100;
  } else {
    const page = val(d.page); const pages = val(d.pages) || null;
    if (page == null) { toast('Entre la page où tu en es.'); return; }
    if (pages && page > pages) { toast(`Ce livre a ${pages} pages.`); return; }
    noteReading(id, { page, pages }); done = pages && page === pages;
  }
  if (done) finish(id); else { closeSheet(); toast('Progression enregistrée.'); }
}

/** Fin de livre : note et avis d'abord, puis la suite. Le livre est « lu » dès l'ouverture. */
function finish(id) {
  if (get(id).status === 'encours') markDay(state.days);
  const b = setStatus(id, 'lu');
  sheet.dataset.kind = 'finish'; sheet.dataset.id = id;
  openSheet(h`<div class="stack"><h2>Fini : ${label(b)}</h2><p class="soft">Tu lui donnes combien ?</p><div id="fin-stars">${starPicker(b.rating)}</div>
    <label class="f">Ton avis, si tu veux<textarea id="fin-review">${b.review}</textarea></label>
    <button class="btn main wide" data-act="fin-next">Voir quoi lire ensuite</button></div>`);
}
function afterFinish(id) {
  const b = get(id); sheet.dataset.kind = 'next';
  const list = picks(b);
  openSheet(h`<div class="stack"><h2>Et maintenant ?</h2>${list.length ? pickCards(list) : h`<p class="soft">Ta pile est vide. Ajoute un livre pour avoir des idées.</p>`}<button class="btn quiet wide" data-act="close">Plus tard</button></div>`);
  sheet.scrollTop = 0; dressPicks();
}

function scanSheet() {
  openSheet(h`<div class="stack"><h2>Scanner le code-barres</h2><div class="video"><video playsinline muted></video><button type="button" class="torch" data-act="torch" aria-pressed="false" aria-label="Flash" hidden>${icon('flash')}</button></div><p class="soft small" id="scan-msg" aria-live="polite">Place le code-barres du dos du livre dans le cadre.</p>
    <form id="isbn" class="row" style="flex-wrap:nowrap"><input name="isbn" inputmode="numeric" placeholder="Ou tape l’ISBN" aria-label="ISBN"><button class="btn">Valider</button></form><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
  sheet.dataset.kind = 'scan'; runCamera(foundIsbn);
}
let setTorch = null; // allume ou éteint le flash de la caméra ouverte
async function toggleTorch(v, el) {
  const on = el.getAttribute('aria-pressed') !== 'true';
  try { await setTorch(on); el.setAttribute('aria-pressed', on); } catch { el.hidden = true; const msg = $('#scan-msg'); if (msg) msg.textContent = 'Le flash ne répond pas sur ce téléphone.'; }
}
/** Lit les codes-barres dans la vidéo du panneau ; `keep` : la caméra reste ouverte après un livre. */
async function runCamera(onBook, { keep = false } = {}) {
  const video = $('video', sheet);
  try {
    const stop = await startScan(video, (isbn) => { if (!keep) stopScan = null; navigator.vibrate?.(60); const msg = $('#scan-msg'); if (keep && msg) msg.textContent = 'Passe au livre suivant quand tu veux.'; onBook(isbn); },
      () => { const msg = $('#scan-msg'); if (msg) msg.textContent = 'Ce code-barres n’est pas un ISBN. Vise celui qui commence par 978 ou 979.'; }, { keep, onTorch: (set) => { const b = $('.torch', sheet); if (b && video.isConnected) { setTorch = set; b.hidden = false; } } });
    if (sheet.open && video.isConnected) stopScan = stop; else stop();
  } catch (e) {
    const msg = $('#scan-msg'); if (!msg) return;
    $('.video', sheet)?.remove();
    msg.textContent = e.name === 'NotAllowedError' ? 'L’accès à la caméra est refusé. Autorise-la dans les réglages du navigateur, ou tape l’ISBN.' : 'La caméra n’est pas disponible. Tape l’ISBN imprimé sous le code-barres.';
  }
}
async function foundIsbn(isbn) {
  const msg = $('#scan-msg'); if (msg) msg.textContent = `Code ${isbn} lu, je cherche le livre…`;
  await lookup(isbn); if (sheet.open && sheet.dataset.kind === 'scan') closeSheet();
}

// ---------- Couverture : photo, image du téléphone ou couverture dessinée ----------
const NO_ROOM = 'Plus de place sur le téléphone pour cette image. Retire une autre photo de couverture, puis réessaie.';
const endCamera = () => { stopScan?.(); stopScan = null; };
const coverTarget = () => (route().name === 'fiche' ? ui.draft : get(route().id));
function coverSheet() {
  const b = coverTarget(); if (!b) return;
  endCamera(); sheet.dataset.kind = 'cover';
  openSheet(h`<div class="stack"><h2>Couverture</h2>
    <button class="btn main wide" data-act="cover-find">Chercher une couverture</button>
    <button class="btn wide" data-act="cover-camera">${icon('photo')}Prendre une photo</button>
    <button class="btn wide" data-act="cover-file">Choisir une image</button>
    ${hasCover(b) ? h`<button class="btn quiet wide" data-act="cover-none">Retirer la couverture</button>` : h`<p class="small soft">Sans image, l’appli dessine une couverture avec le titre.</p>`}
    <button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
/** Les couvertures des autres éditions : un toucher suffit pour en prendre une. */
let choices = [];
function coverFind() {
  const b = coverTarget(); if (!b) return;
  if (!navigator.onLine) { toast('Pas de réseau : réessaie avec une connexion.'); return; }
  endCamera(); sheet.dataset.kind = 'covers';
  openSheet(h`<div class="stack"><h2 tabindex="-1" autofocus style="outline:0">Chercher une couverture</h2><p class="small soft" id="covers-msg" role="status"></p>
    <div id="covers-fr" class="pickCovers"></div><h3 id="covers-more" hidden>Autres langues</h3><div id="covers-other" class="pickCovers"></div>
    <form id="covers" class="row" style="flex-wrap:nowrap"><input type="search" name="q" placeholder="Autre titre, auteur ou ISBN" aria-label="Autre titre, auteur ou ISBN" enterkeyhint="search" autocomplete="off"><button class="btn">Chercher</button></form>
    <button class="btn quiet wide" data-act="cover">Retour</button></div>`);
  sheet.scrollTop = 0; findCoversFor(b, '');
}
async function findCoversFor(b, q) {
  const list = choices = []; const live = () => choices === list && sheet.open && sheet.dataset.kind === 'covers';
  const boxes = { true: $('#covers-fr'), false: $('#covers-other') }; Object.values(boxes).forEach((el) => { el.innerHTML = ''; }); $('#covers-more').hidden = true;
  const msg = $('#covers-msg'); const say = (text) => { if (live()) msg.textContent = text; };
  const left = () => sheet.querySelectorAll('.pickCovers button').length;
  if (!q && !b.title && !b.series) { say('Donne un titre ou un ISBN pour lancer la recherche.'); return; }
  say('Recherche en cours…');
  // Les nouvelles s'ajoutent à la fin : rien ne bouge sous le doigt.
  const add = (news) => {
    if (!live()) return;
    for (const o of news) {
      boxes[!!o.french].insertAdjacentHTML('beforeend', h`<button type="button" data-act="cover-pick" data-v="${list.push(o) - 1}" aria-label="Choisir : ${o.title}"><img src="${o.cover}" alt=""></button>`);
      if (!o.french) $('#covers-more').hidden = false;
    }
  };
  let failed = 0;
  try { failed = await findCovers(b, q, add); } catch { say('Les catalogues ne répondent pas. Réessaie dans un moment, ou prends le livre en photo.'); return; }
  const late = failed && !boxes.true.children.length ? ' Un catalogue n’a pas répondu : réessaie plus tard pour en voir plus.' : '';
  say((left() ? 'Touche la bonne couverture.' : 'Aucune couverture trouvée. Essaie un autre titre, ou prends le livre en photo.') + late);
}
/** Retire de la grille une image absente ou vide. */
function dropCover(e) {
  const el = e.target.closest?.('.pickCovers button'); if (!el || (e.type === 'load' && e.target.naturalWidth >= 10)) return;
  el.remove(); if (!$('#covers-other')?.children.length) { const more = $('#covers-more'); if (more) more.hidden = true; }
  const msg = $('#covers-msg'); if (msg?.textContent.startsWith('Touche') && !$('.pickCovers button', sheet)) msg.textContent = 'Aucune couverture trouvée. Essaie un autre titre, ou prends le livre en photo.';
}
document.addEventListener('error', dropCover, true); document.addEventListener('load', dropCover, true);
async function coverCamera() {
  endCamera();
  openSheet(h`<div class="stack"><h2>Prendre une photo</h2><div class="frame"><video playsinline muted></video></div>
    <p class="soft small" id="cover-msg" aria-live="polite">Remplis le cadre avec la couverture. Tu pourras ajuster ensuite.</p>
    <button class="btn main wide" data-act="cover-snap" disabled>Photographier</button><button class="btn quiet wide" data-act="cover">Retour</button></div>`);
  const video = $('video', sheet);
  try {
    const stop = await openCamera(video);
    if (!sheet.open || !video.isConnected) { stop(); return; }
    stopScan = stop; $('[data-act=cover-snap]', sheet).disabled = false;
  } catch (e) {
    if (!video.isConnected) return;
    $('.frame', sheet).remove(); $('[data-act=cover-snap]', sheet).remove();
    $('#cover-msg').textContent = e.name === 'NotAllowedError' ? 'L’accès à la caméra est refusé. Autorise-la dans les réglages du téléphone, ou choisis une image.' : 'La caméra n’est pas disponible. Tu peux choisir une image.';
    $('#cover-msg').insertAdjacentHTML('afterend', '<button class="btn main wide" data-act="cover-file">Choisir une image</button>');
  }
}
let cut = null;
function adjustCover(pic) {
  openSheet(h`<div class="stack"><h2>Ajuster</h2><div class="frame adjust"></div>
    <label class="f">Grossir<input type="range" min="1" max="4" step="0.01" value="1"></label>
    <p class="small soft">Fais glisser l’image pour la centrer.</p>
    <button class="btn main wide" data-act="cover-use">Utiliser cette image</button><button class="btn quiet wide" data-act="cover">Recommencer</button></div>`);
  sheet.scrollTop = 0; cut = cropper($('.frame', sheet), $('input', sheet), pic);
}
function coverFile() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
  input.onchange = async () => {
    try { const pic = await openImage(input.files[0]); if (coverTarget()) { sheet.dataset.kind = 'cover'; adjustCover(pic); } } catch { toast('Cette image n’est pas lisible. Essaies-en une autre.'); }
  };
  input.click();
}
async function setCover(next) {
  if (isPhoto(next)) await learn(next, photoSrc(next)); // la couleur d'abord : écran et widget changent en même temps que l'image
  if (route().name === 'fiche') { ui.draft.cover = next; closeSheet(); return; } // enregistrée avec la fiche
  const { id } = route(); const old = get(id).cover;
  // `updatedAt` ne bouge pas : ce n'est pas une lecture.
  const apply = (c) => { if (!get(id)) return true; if (!keepPhoto(c)) { if (sheet.open) closeSheet(); toast(NO_ROOM); return false; } get(id).cover = c; commit(); return true; };
  if (!apply(next)) return;
  closeSheet(); toast(next ? 'Couverture enregistrée.' : 'Couverture retirée.', () => { apply(old); render(); });
}

function seriesSheet(key) {
  const s = seriesMap(state.books).get(key); const n = nextInSeries(s, state.totals, found.series);
  openSheet(h`<form id="total" data-key="${key}" class="stack"><h2>${s.name}</h2>
    <label class="f">Nombre de tomes, si la série est terminée<input name="total" inputmode="numeric" value="${state.totals[key]}"></label>
    <p class="small soft">L’appli arrête de proposer une suite après le dernier tome.</p>
    ${native.watches && state.alerts && h`<div class="chips">${chip('news-mute', key, 'Me prévenir des nouveaux tomes', !state.quiet[key])}</div>`}
    ${n && !n.known && h`<button type="button" class="btn" data-act="next-volume" data-v="${key}">Ajouter le tome ${n.item.volume}</button>`}
    <button class="btn main wide">Enregistrer</button><button type="button" class="btn quiet wide" data-act="close">Fermer</button></form>`);
}

// ---------- Fichiers ----------
function download(name, text, type) {
  if (native.isNative) { native.saveFile(name, text, type); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function exportData() {
  state.lastExport = Date.now(); commit();
  download(`lecture-${new Date().toLocaleDateString('sv')}.json`, JSON.stringify({ ...state, photos: photosOf(state.books) }, null, 1), 'application/json');
  render(); if (!native.isNative) toast('Sauvegarde enregistrée dans tes téléchargements.');
}
let incoming = null;
function importData() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => {
    try {
      const text = await input.files[0].text(); const next = readBackup(text);
      incoming = { next, photos: backupPhotos(text, next.books) };
      if (!state.books.length) { restore(); return; }
      openSheet(h`<div class="stack"><h2>Reprendre cette sauvegarde ?</h2><p class="soft">Elle contient ${n2(next.books.length, 'livre')}. Elle remplacera les ${n2(state.books.length, 'livre')} de ce téléphone.</p>
        <button class="btn main wide" data-act="restore">Remplacer</button><button class="btn quiet wide" data-act="close">Garder mes livres</button></div>`);
    } catch (e) { toast(e.message); }
  };
  input.click();
}
function restore() {
  const before = structuredClone(state); const photosBefore = photosOf(state.books); const { next, photos } = incoming; incoming = null;
  replaceState(next); const lost = restorePhotos(photos); commit();
  if (sheet.open) closeSheet(); go('livres');
  toast(`${n2(state.books.length, 'livre repris', 'livres repris')}.${lost ? ` Plus de place pour ${n2(lost, 'photo')} de couverture.` : ''}`, () => { replaceState(before); restorePhotos(photosBefore); commit(); render(); });
}

// ---------- Import de la Kobo ----------
let fromKobo = null; // { rows, same, closed }, voir `plan` dans kobo.js
const KOBO_ERRORS = {
  absent: 'Ce dossier n’est pas celui de la Kobo. Choisis KOBOeReader lui-même, pas un de ses dossiers.',
  debranchee: 'La Kobo n’est pas joignable. Vérifie le câble et touche « Connecter » sur la liseuse.',
  illisible: 'Le fichier de la Kobo n’est pas lisible. Débranche-la, rebranche-la, puis réessaie.',
};
function koboStart() {
  if (native.readsKobo && native.koboKnown()) { koboRead(); return; }
  koboHelp();
}
function koboHelp(error = '') {
  sheet.dataset.kind = 'kobo';
  openSheet(h`<div class="stack"><h2>Importer ma Kobo</h2>${error && h`<p role="alert">${error}</p>`}
    ${native.readsKobo ? h`<ol class="steps"><li>Branche la Kobo au téléphone avec un câble USB-C.</li><li>Sur la Kobo, touche <b>Connecter</b>.</li>
        <li>Touche le bouton ci-dessous. Dans la fenêtre qui s’ouvre, choisis <b>KOBOeReader</b> dans le menu ☰, puis <b>Utiliser ce dossier</b>.</li></ol>
      ${error && native.koboKnown() ? h`<button class="btn main wide" data-act="kobo-read">Réessayer</button><button class="btn wide" data-act="kobo-choose">Choisir la Kobo à nouveau</button>`
        : h`<button class="btn main wide" data-act="kobo-choose">Choisir la Kobo</button>`}
      <button class="btn quiet wide" data-act="kobo-file">J’ai déjà copié le fichier</button>`
    : h`<ol class="steps"><li>Branche la Kobo et touche <b>Connecter</b> sur son écran.</li><li>Ouvre son dossier caché <b>.kobo</b>.</li><li>Choisis le fichier <b>KoboReader.sqlite</b>, ou une copie.</li></ol>
      <button class="btn main wide" data-act="kobo-file">Choisir le fichier</button>`}
    <button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
function koboRead(choose = false) {
  koboWait(); native.openKobo(kobo.COLUMNS, kobo.BOOKS, choose);
}
function koboWait() {
  sheet.dataset.kind = 'kobo';
  openSheet(h`<div class="stack"><h2>Importer ma Kobo</h2><p class="soft" role="status">Lecture de la Kobo en cours…</p><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
/** Réponse de l'appli Android : { rows } ou { error }. Ignorée si le panneau a été fermé entre-temps. */
window.lectureKobo = (r) => {
  if (!sheet.open || sheet.dataset.kind !== 'kobo') return;
  if (r.rows) koboFound(r.rows); else koboHelp(KOBO_ERRORS[r.error] || '');
};
function koboFile() {
  const input = document.createElement('input'); input.type = 'file'; // sans filtre : les téléphones ne connaissent pas ce type de fichier
  input.onchange = async () => {
    koboWait();
    try { const rows = await kobo.readFile(input.files[0]); if (sheet.open && sheet.dataset.kind === 'kobo') koboFound(rows); } catch (e) { if (sheet.open) koboHelp(e.message); }
  };
  input.click();
}
function koboFound(rows) {
  fromKobo = kobo.plan(kobo.koboBooks(rows), state.books);
  koboSheet(); sheet.scrollTop = 0;
}
const koboState = (k) => (k.status === 'lu' ? 'Lu' : `${k.pct} %`);
const bookState = (b) => (b.status === 'encours' ? `${progress(b)} %` : STATUSES[b.status]);
function koboRow({ k, target, sure, on }, i) {
  const b = target && get(target); const same = b && kobo.advance(b, k) === b;
  const change = !b ? `Nouveau, ${koboState(k).toLowerCase()}` : `${kobo.moves(b, k) ? `${bookState(b)} → ${koboState(k)}` : `Déjà à jour, ${bookState(b).toLowerCase()}`}${kobo.lacksEpub(b) ? ', ajoute l’epub à la fiche' : ''}`;
  return h`<div class="koboRow"><label><input type="checkbox" data-kobo="${i}" ${on ? 'checked' : ''} ${same ? 'disabled' : ''}><span><b>${b ? label(b) : label(k)}</b>
      ${b && norm(k.raw) !== norm(b.title) && norm(k.raw) !== norm(label(b)) ? h`<span class="small soft">Sur la Kobo : ${k.raw}</span>` : !b && h`<span class="small soft">${k.authors.join(', ')}</span>`}
      <span class="small num">${change}${b && !same && kobo.goesBack(b, k) ? ', la Kobo est en retrait' : ''}</span></span></label>
    ${sure && b ? '' : h`<select data-kobo-to="${i}" aria-label="Fiche pour ${k.raw}"><option value="">Nouveau livre</option>${[...state.books].sort(bySeries).map((o) =>
      h`<option value="${o.id}" ${o.id === target ? 'selected' : ''}>${label(o)}</option>`)}</select>`}</div>`;
}
function koboSheet() {
  const { rows, same, closed } = fromKobo; const n = rows.filter((r) => r.on).length;
  const rest = [same && `${n2(same, 'livre')} déjà à jour.`, closed && `${n2(closed, 'livre jamais ouvert', 'livres jamais ouverts')} sur la Kobo, laissé${closed > 1 ? 's' : ''} de côté.`].filter(Boolean).join(' ');
  openSheet(h`<div class="stack"><h2>${rows.length ? 'Ce que dit ta Kobo' : 'Rien de nouveau sur la Kobo'}</h2>
    ${rows.length ? h`<p class="small soft">Coche ce que tu veux reprendre. Si un livre est mal reconnu, choisis sa fiche dans la liste.</p><div>${rows.map(koboRow)}</div>` : ''}
    ${rest && h`<p class="small soft">${rest}</p>`}
    ${rows.length ? h`<button class="btn main wide" data-act="kobo-apply" ${n ? '' : 'disabled'}>${n ? `Reprendre ${n2(n, 'livre')}` : 'Reprendre'}</button>` : ''}
    <button class="btn quiet wide" data-act="close">Fermer</button></div>`);
}
/** Une fiche ne reçoit qu'un livre de la Kobo : la dernière ligne choisie l'emporte. */
function koboAim(i, id) {
  const { rows } = fromKobo;
  rows.forEach((r, j) => { if (id && j !== i && r.target === id) rows[j] = { ...kobo.aim(r.k, null, false), on: false }; });
  rows[i] = { ...kobo.aim(rows[i].k, id && get(id)), sure: false };
  koboSheet();
}
function koboApply() {
  const before = structuredClone(state); const added = []; const done = [];
  for (const { k, target } of fromKobo.rows.filter((r) => r.on)) {
    const i = state.books.findIndex((b) => b.id === target);
    // Le calendrier note le jour de lecture donné par la liseuse, pas celui de l'import.
    if (k.readAt && k.readAt <= Date.now() && (i < 0 ? k.status === 'encours' : !kobo.goesBack(state.books[i], k))) markDay(state.days, k.readAt);
    if (i < 0) { added.push(addBook(kobo.fresh(k))); continue; }
    const old = state.books[i]; state.books[i] = kobo.advance(old, k);
    if (state.books[i].status === 'lu' && old.status !== 'lu') done.push(state.books[i]);
  }
  const n = fromKobo.rows.filter((r) => r.on).length; fromKobo = null;
  commit(); dressAdded(added);
  // Un livre fini sur la liseuse appelle sa note, comme dans l'appli. Le panneau reste ouvert : sa fermeture viderait la suite.
  const last = done.filter((b) => !b.rating).sort((x, y) => y.finishedAt - x.finishedAt)[0];
  if (last) { finish(last.id); return; }
  closeSheet();
  toast(`${n2(n, 'livre repris', 'livres repris')} de la Kobo.`, () => { replaceState(before); commit(); render(); });
}
/** Cherche la couverture des livres venus de la Kobo, qui ne donne que titre et auteur. */
async function dressAdded(books) {
  for (const { id } of books) {
    const b = get(id); if (!b || b.cover || !navigator.onLine) continue;
    try {
      const got = await details(b); const i = state.books.findIndex((x) => x.id === id);
      if (!got || i < 0 || state.books[i].cover) continue;
      state.books[i] = { ...state.books[i], cover: got.cover, pages: state.books[i].pages || got.pages || null, isbn: state.books[i].isbn || got.isbn || '' };
      commit(); showTidied();
    } catch { /* catalogue injoignable : la couverture dessinée suffit */ }
  }
}

// ---------- Envoi d'epub à la Kobo ----------
const SEND_ERRORS = {
  wifi: 'Le téléphone n’est pas en wifi. Connecte-le au même wifi que la Kobo.',
  copie: 'Un livre n’a pas pu être lu. S’il est en ligne, télécharge-le d’abord sur le téléphone. Vérifie aussi qu’il reste de la place.',
  page: 'L’envoi n’a pas pu démarrer. Ferme ce panneau, puis réessaie.',
};
/** `s` : l'état donné par l'appli Android, voir `state` dans Sender.java. */
function sendSheet(s = { url: '', books: [], error: '', refused: 0 }) {
  sheet.dataset.kind = 'send';
  const sent = s.books.filter((b) => b.sent).length;
  const wrong = [SEND_ERRORS[s.error], s.refused && `${n2(s.refused, 'fichier n’est pas un epub', 'fichiers ne sont pas des epub')}.`].filter(Boolean);
  if (!s.books.length || !s.url) {
    openSheet(h`<div class="stack"><h2>Envoyer un epub</h2>${wrong.map((t) => h`<p role="alert">${t}</p>`)}
      <ol class="steps"><li>Mets le téléphone et la Kobo sur le même wifi.</li><li>Choisis un ou plusieurs epub sur le téléphone.</li><li>L’appli affiche une adresse à ouvrir sur la Kobo.</li></ol>
      <button class="btn main wide" data-act="send-choose">Choisir les epub</button><button class="btn quiet wide" data-act="close">Fermer</button></div>`);
    return;
  }
  const at = sheet.scrollTop;
  openSheet(h`<div class="stack"><h2>${sent === s.books.length ? 'C’est envoyé' : 'Sur la Kobo'}</h2>${wrong.map((t) => h`<p role="alert">${t}</p>`)}
    <ol class="steps"><li>Touche <b>Plus</b>, puis <b>Fonctionnalités bêta</b>, et démarre le navigateur web.</li><li>Tape cette adresse :</li></ol>
    <p class="sendUrl num">${s.url.replace('http://', '')}</p>
    <p class="small soft" role="status">${sent ? `${n2(sent, 'livre parti', 'livres partis')} vers la Kobo. Reviens à son accueil pour ${sent > 1 ? 'les' : 'le'} retrouver.` : s.seen ? 'La page est ouverte. Touche un livre sur la Kobo pour le télécharger.' : 'En attente de la Kobo…'}</p>
    <div>${s.books.map((b) => h`<div class="sendRow"><span>${b.name.replace(/(\.kepub)?\.epub$|\.kepub$/i, '')}</span><span class="small ${b.sent ? '' : 'soft'}">${b.sent ? 'Envoyé' : 'Prêt'}</span></div>`)}</div>
    <p class="small soft">Garde ce panneau ouvert pendant l’envoi. Tant qu’il l’est, les appareils de ton wifi peuvent aussi télécharger ces livres.</p>
    <details><summary>La page ne s’ouvre pas ?</summary><p class="small soft">Vérifie que les deux appareils sont sur le même wifi, pas un wifi invité, et coupe le VPN du téléphone s’il y en a un. Tape l’adresse en entier, avec http:// devant si besoin : ${s.url}</p></details>
    <button class="btn ${sent === s.books.length ? 'main' : ''} wide" data-act="close">Terminer</button><button class="btn quiet wide" data-act="send-choose">Ajouter d’autres epub</button></div>`);
  sheet.scrollTop = at;
}
function sendChoose() {
  const btn = $('[data-act=send-choose]', sheet); btn.disabled = true; btn.textContent = 'Préparation…';
  native.openSend();
}
window.lectureSend = (s) => {
  if (sheet.open && sheet.dataset.kind === 'send') sendSheet(s); else if (s.books.length) native.stopSend(); // panneau fermé pendant la copie
};

// ---------- Actions ----------
const press = (el) => { [...el.parentElement.children].forEach((c) => c.setAttribute('aria-pressed', c === el)); };
const paintStars = (el, n) => { const box = el.closest('.stars').parentElement; const old = el.closest('.stars'); old.outerHTML = starPicker(n); $(`[data-v="${n || 1}"]`, box.querySelector('.stars'))?.focus(); };

const ACTIONS = {
  close: closeSheet, 'session-drop': dropSession, 'pin-widget': () => native.pinWidget(), scan: scanSheet, export: exportData, import: importData, restore,
  'backup-help': () => backupHelp(), 'backup-choose': () => native.openBackup(backupText()), 'backup-now': backupNow, 'backup-stop': () => { native.stopBackup(); render(); },
  back: () => { if (history.length > 1) history.back(); else go('livres'); },
  manual: () => openForm({ title: validIsbn(ui.searching) ? '' : ui.searching }),
  choose: (v) => openForm(ui.results[v]),
  right: rightSheet, 'right-use': useRight,
  verify: () => { if (navigator.onLine) verifyStart(); else toast('Pas de réseau : réessaie avec une connexion.'); }, 'verify-apply': verifyApply,
  edit: (v) => openForm({ ...get(v) }, v),
  ray: (v) => { prefs.ray = v; savePrefs(); render(); $(`[data-act=ray][data-v=${v}]`)?.focus({ preventScroll: true }); },
  // Une page de rayon ouverte directement n'a pas de page précédente.
  'ray-back': () => { if (history.length > 1) history.back(); else go('livres'); },
  view: (v) => { prefs.view = v; savePrefs(); render(); },
  'pick-open': pickSheet,
  'syn-more': (v, el) => { const open = el.getAttribute('aria-expanded') !== 'true'; el.setAttribute('aria-expanded', open); el.previousElementSibling.classList.toggle('all', open); el.textContent = open ? 'Réduire' : 'Lire la suite'; },
  mood: (v) => { ui.mood = v; ui.from = 0; repaintIdeas(`[data-v=${v}]`); },
  'more-ideas': () => { ui.from += IDEAS; repaintIdeas('[data-act=more-ideas]'); },
  // Toucher la couverture déjà au centre ouvre le livre.
  fil: (v, el) => { const x = thread[v]; if (el.getAttribute('aria-pressed') !== 'true') moveThread(Number(v)); else if (x.pick && !x.pick.known) pickSheet(shownPicks.indexOf(x.pick)); else go(`livre/${x.book.id}`); },
  'all-read': () => { ui.q = ''; go('livres/statut/lu'); },
  sview: (v) => { ui.sview = v; render(); $(`[data-act=sview][data-v=${v}]`)?.focus({ preventScroll: true }); scrollTo(0, 0); },
  by: (v) => { ui.by = v; ui.all = false; render(); }, 'all-rows': () => { ui.all = !ui.all; render(); },
  cal: (v) => { ui.cal = Math.min(0, ui.cal + Number(v)); render(); },
  'read-day': (v) => { if (state.days.includes(v)) state.days = state.days.filter((d) => d !== v); else state.days.push(v); commit(); render(); },
  'read-in': (v, el) => answerYear([v], el.dataset.yes ? reviewYear() : 0), 'read-none': () => answerYear(undated(state.books).map((b) => b.id), 0),
  story: (v) => { if (v === 'close') leaveStory(); else storyTo(tale.step + Number(v)); }, 'story-again': () => storyTo(0),
  'wall-share': () => sendWall(true), 'wall-save': () => sendWall(false), 'app-update': () => native.openUrl(APK),
  'update-check': checkUpdate, 'update-install': installUpdate,
  month: (v) => { ui.month = ui.month === Number(v) ? null : Number(v); render(); },
  torch: toggleTorch, 'shop-buy': shopToggle, 'shop-want': shopWant, 'shop-scan': shopScan, 'shop-take': shopTake, 'shop-other': () => { shopSeen = unknown(shopSeen.raw, shopSeen.isbn); paintShop(); },
  'shop-form': () => { const { raw, isbn } = shopSeen; closeSheet(); openForm({ ...(raw || { title: '', isbn }), copies: { papier: true } }); }, 'shop-undo': () => { shopSeen.undo(); shopSeen = null; paintShop(); },
  lend: lendSheet, returned,
  'lend-to': (v, el) => { $('#lend').to.value = v; press(el); },
  'lend-remind': (v, el) => { $('#lend').dataset.remind = v; press(el); $('#lend-date').hidden = v !== 'date'; },
  progress: progressSheet, finish, series: seriesSheet,
  send: () => sendSheet(), 'send-choose': sendChoose,
  kobo: koboStart, 'kobo-read': () => koboRead(), 'kobo-choose': () => koboRead(true), 'kobo-file': koboFile, 'kobo-apply': koboApply,
  cover: coverSheet, 'cover-find': coverFind, 'cover-pick': (v) => setCover(choices[v].cover), 'cover-camera': coverCamera, 'cover-file': coverFile, 'cover-none': () => setCover(''),
  'cover-snap': () => { const pic = snapshot($('video', sheet)); endCamera(); adjustCover(pic); },
  'cover-use': () => setCover(newPhoto(cut())),
  status: (v) => { const { id } = route(); if (v === get(id).status) return; if (v === 'lu') finish(id); else { setStatus(id, v); render(); } },
  copy: (v) => { const b = get(route().id); const next = pickCopy(b, v); if (next) { setCopies(b.id, next); render(); $(`[data-act=copy][data-v="${v}"]`)?.focus({ preventScroll: true }); } },
  'copies-add': () => { const { id, copies, isbn } = offered; const old = get(id); const before = { ...withCopies(copiesOf(old)), isbn: old.isbn, isbns: old.isbns };
    setCopies(id, addCopies(old, copies), isbn); go(`livre/${id}`); toast(`${label(old)} : ${copiesText(get(id))}.`, () => { if (get(id)) { Object.assign(get(id), before); commit(); render(); } }); },
  'copies-see': () => go(`livre/${offered.id}`),
  'copies-other': () => { const { raw } = offered; closeSheet(); openForm(raw); },
  unit: (v) => { const { id } = $('#progress').dataset; const b = get(id); update(id, v === 'pct' ? { unit: v, pct: b.unit === 'pages' ? progress(b) : b.pct } : { unit: v, page: b.pages && b.unit === 'pct' ? Math.round((b.pages * b.pct) / 100) : b.page }); progressSheet(id); },
  star: (v, el) => {
    const n = Number(v);
    if (sheet.open) { const b = get(sheet.dataset.id); const next = b.rating === n ? 0 : n; update(b.id, { rating: next }); paintStars(el, next); return; }
    if (route().name === 'fiche') { ui.draft.rating = ui.draft.rating === n ? 0 : n; paintStars(el, ui.draft.rating); return; }
    const b = get(route().id); const next = b.rating === n ? 0 : n; update(b.id, { rating: next }); paintStars(el, next);
  },
  'fin-next': () => afterFinish(sheet.dataset.id),
  'd-status': (v, el) => { ui.draft.status = v; press(el); $('#d-rating').hidden = !['lu', 'abandonne'].includes(v); $('#d-finished').hidden = v !== 'lu'; },
  'd-kind': (v, el) => { ui.draft.kind = v; press(el); },
  'd-copy': (v) => { const next = pickCopy(ui.draft, v); if (next) { Object.assign(ui.draft, withCopies(next)); $('#d-copies').innerHTML = put(copyChips('d-copy', ui.draft)); $(`[data-act=d-copy][data-v="${v}"]`)?.focus({ preventScroll: true }); } },
  'd-genre': (v, el) => { const g = ui.draft.genres; ui.draft.genres = g.includes(v) ? g.filter((x) => x !== v) : [...g, v]; el.setAttribute('aria-pressed', !g.includes(v)); },
  'pick-start': (v) => {
    const { item } = shownPicks[v]; ui.fil = null; setStatus(item.id, 'encours');
    if (sheet.open) closeSheet(); else render();
    toast(`Bonne lecture : ${label(item)}.`); scrollTo(0, 0);
  },
  'pick-add': (v) => {
    const { item } = shownPicks[v]; const b = addBook({ ...item, status: 'alire', owned: false });
    repaintPicks(); toast(`${label(b)} est dans ta pile, à acheter.`, () => { state.books = state.books.filter((x) => x.id !== b.id); commit(); repaintPicks(); });
  },
  'pick-hide': (v) => {
    const k = bookKey(shownPicks[v].item); state.dismissed[k] = Date.now() + 30 * DAY; commit(); repaintPicks();
    toast('Écarté pour 30 jours.', () => { delete state.dismissed[k]; commit(); repaintPicks(); });
  },
  undismiss: () => { state.dismissed = {}; commit(); render(); toast('Tous les livres peuvent revenir.'); },
  'next-volume': (v) => { const n = nextInSeries(seriesMap(state.books).get(v), state.totals, found.series); if (sheet.open) closeSheet(); openForm(n.item); },
  'add-tome': (v) => { const [key, volume] = v.split('#'); const s = seriesMap(state.books).get(key); openForm(tomeItem(s.name, Number(volume), s.books[0], found.series[key])); },
  'tome-buy': (v) => {
    const t = newTomes().find((x) => `${x.key}#${x.volume}` === v); if (!t || t.book) return;
    const b = addBook({ ...tomeOf(t), status: 'alire', ...withCopies({ papier: false }) }); render();
    toast(`${label(b)} est à acheter.`, () => { state.books = state.books.filter((x) => x.id !== b.id); commit(); render(); });
  },
  'news-on': () => { state.alerts = true; commit(); native.askNotify(); native.checkReleases(); render(); }, 'news-off': () => { state.alerts = false; commit(); render(); },
  'news-mute': (v, el) => { if (state.quiet[v]) delete state.quiet[v]; else state.quiet[v] = 1; commit(); el.setAttribute('aria-pressed', !state.quiet[v]); },
  delete: (v) => {
    const i = state.books.findIndex((b) => b.id === v); const [b] = state.books.splice(i, 1); commit(); go('livres');
    toast(`${label(b)} est supprimé.`, () => { state.books.splice(i, 0, b); commit(); render(); });
  },
  day: (v) => { const d = Number(v); const r = state.reminder; r.days = r.days.includes(d) ? r.days.filter((x) => x !== d) : [...r.days, d]; commit(); render(); },
  'remind-on': () => { if (dayOk()) { native.enableReminder(true); render(); } }, 'remind-off': () => { native.enableReminder(false); render(); },
  'remind-try': () => native.tryReminder(), 'remind-settings': () => native.notificationSettings(),
  'cal-google': () => { if (dayOk()) native.openUrl(reminder(state.reminder).google); },
  'cal-ics': () => { if (dayOk()) download('rappel-lecture.ics', reminder(state.reminder).ics, 'text/calendar'); },
};
const dayOk = () => { if (state.reminder.days.length) return true; toast('Choisis au moins un jour.'); return false; };
const repaintPicks = () => { if (sheet.open && sheet.dataset.kind === 'next') afterFinish(sheet.dataset.id); else if (sheet.open) closeSheet(); else render(); };

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]'); if (el) ACTIONS[el.dataset.act]?.(el.dataset.v, el);
});
const FORMS = {
  search: (el) => { const q = el.q.value.trim(); if (q) { el.q.blur(); runSearch(q); } },
  covers: (el) => { const q = el.q.value.trim(); if (q) { el.q.blur(); findCoversFor(coverTarget(), q); } },
  right: (el) => { const q = el.q.value.trim(); if (q) { el.q.blur(); findRight(q); } },
  lend: submitLend, book: submitForm, progress: submitProgress,
  isbn: (el) => { const isbn = validIsbn(el.isbn.value); if (!isbn) { $('#scan-msg').textContent = 'Cet ISBN n’est pas valide. Vérifie les chiffres sous le code-barres.'; return; } if (sheet.dataset.kind === 'shop') { el.reset(); el.isbn.blur(); shopLook(isbn); return; } stopScan?.(); stopScan = null; foundIsbn(isbn); },
  goal: (el) => {
    const n = Number(el.goal.value);
    if (el.goal.value.trim() && !(Number.isInteger(n) && n >= 0 && n <= 1000)) { toast('Entre un nombre de livres.'); return; }
    if (n) state.goals[ui.year] = n; else delete state.goals[ui.year];
    commit(); render(); toast(n ? `Objectif : ${n2(n, 'livre')} en ${ui.year}.` : 'Objectif retiré.');
  },
  total: (el) => { const n = Number(el.total.value); if (Number.isInteger(n) && n > 0) state.totals[el.dataset.key] = n; else delete state.totals[el.dataset.key]; commit(); closeSheet(); },
};
document.addEventListener('submit', (e) => { e.preventDefault(); FORMS[e.target.id]?.(e.target); });
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'q') { ui.q = t.value; const at = t.selectionStart; render(); const q = $('#q'); q.focus(); q.setSelectionRange(at, at); }
  if (t.name === 'to' && t.form?.id === 'lend') [...($('#lend-people')?.children || [])].forEach((c) => c.setAttribute('aria-pressed', norm(c.dataset.v) === norm(t.value)));
  if (t.id === 'review') update(route().id, { review: t.value });
  if (t.id === 'fin-review') update(sheet.dataset.id, { review: t.value });
  if (t.id === 'time' && t.value) { state.reminder.time = t.value; commit(); }
  // Garde la saisie si la page est redessinée.
  if (t.closest?.('#book') && t.name) ui.draft[t.name] = t.name === 'authors' ? t.value.split(',').map((s) => s.trim()) : t.value;
});

document.addEventListener('change', (e) => {
  const { kobo: row, koboTo, verify } = e.target.dataset;
  if (verify && review) { const at = sheet.scrollTop; review.rows[verify].on = e.target.checked; verifySheet(); sheet.scrollTop = at; $(`[data-verify="${verify}"]`, sheet)?.focus({ preventScroll: true }); }
  if (row && fromKobo) { fromKobo.rows[row].on = e.target.checked; koboSheet(); $(`[data-kobo="${row}"]`, sheet)?.focus(); }
  if (koboTo && fromKobo) { koboAim(Number(koboTo), e.target.value); $(`[data-kobo-to="${koboTo}"]`, sheet)?.focus(); }
  if (e.target.id === 'year') { ui.year = Number(e.target.value); ui.month = null; render(); }
  if (e.target.id === 'taste-year') { ui.taste = e.target.value === 'tout' ? 'tout' : Number(e.target.value); ui.all = false; render(); }
  if (e.target.closest?.('#book') && ['series', 'volume'].includes(e.target.name) && ui.draft) { delete ui.draft.ref; $('#d-series').innerHTML = put(draftSeries()); fillSeries(ui.draft); }
});

// ---------- Couleurs ----------
/** Les boutons prennent la couleur du livre affiché, sinon celle du livre en cours. */
function dressPage(name = route().name, id = route().id) {
  const reading = state.books.filter((b) => b.status === 'encours').sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const b = (name === 'bilan' && tale?.book) || (name === 'livre' && get(id)) || (name === '' && $('.filHero', view) && thread[threadAt()].book) || reading;
  const t = b && tint(b.cover, tintName(b)); const root = document.documentElement.style;
  if (t) { root.setProperty('--accent', t.light); root.setProperty('--on-accent', t.on); } else { root.removeProperty('--accent'); root.removeProperty('--on-accent'); }
  $('meta[name=theme-color]').content = t && $('.hero, .story:not(.end)', view) ? t.deep : '#111113';
  learnTints();
}
/** Couleur d'une couverture de Google : lue sur l'image d'Open Library du même livre, si elle existe. */
const helped = new Set();
async function learnElsewhere(url) {
  const b = state.books.find((x) => x.cover === url);
  if (!b || learned(url) || helped.has(url) || !navigator.onLine || Date.now() - (found.noTint?.[url] || 0) < 7 * DAY) return false;
  helped.add(url);
  // L'appli Android sait lire l'image elle-même : c'est la seule façon d'avoir la couleur de cette édition précise.
  const own = await native.fetchImage(url); if (own && await learn(url, own, false)) return true;
  if (b.isbn && await learn(url, `https://covers.openlibrary.org/b/isbn/${b.isbn}-M.jpg?default=false`)) return true;
  try {
    const twin = await details(b);
    if (twin && await learn(url, twin.cover)) return true;
    (found.noTint ||= {})[url] = Date.now(); saveFound();
  } catch { /* catalogue injoignable : on réessaiera à la prochaine ouverture */ }
  return false;
}
/** Cherche les couleurs manquantes, puis repeint sans redessiner la page : une saisie en cours est gardée. */
async function learnTints() {
  const shown = [...document.querySelectorAll('[data-tint]')].map((el) => el.dataset.tint);
  const onWidget = native.isNative ? widgetBooks(state.books).map((b) => b.cover) : []; // même si l'écran ne les montre pas
  const urls = [...new Set([...shown, ...onWidget])].filter(Boolean);
  let news = false;
  await Promise.all(urls.map(async (url) => {
    if (!await (unreadable(url) ? learnElsewhere(url) : learn(url, photoSrc(url)))) return;
    news = true;
    document.querySelectorAll('[data-tint]').forEach((el) => {
      if (el.dataset.tint === url) Object.entries(tint(url, el.dataset.name)).forEach(([k, v]) => el.style.setProperty(`--${k}`, v));
    });
    dressPage();
  }));
  if (news) publishShelf();
}

// Glisser le doigt sur le fil fait passer au livre voisin.
let swipe = null;
view.addEventListener('touchstart', (e) => { swipe = e.touches.length === 1 && e.target.closest('.fil') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
view.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const dx = e.changedTouches[0].clientX - swipe[0]; const dy = e.changedTouches[0].clientY - swipe[1]; swipe = null;
  if (Math.abs(dx) < 35 || Math.abs(dx) < Math.abs(dy)) return;
  e.preventDefault(); // sinon le geste compte aussi comme un toucher
  moveThread(threadAt() - Math.sign(dx));
});

// ---------- Navigation ----------
let last = null;
function render() {
  const { name, id } = route();
  if (name === 'fini') { // le widget envoie ici quand la dernière page est atteinte
    history.replaceState(null, '', '#/');
    if (get(id)?.status === 'encours') { render(); finish(id); return; }
    render(); return;
  }
  if (name === 'fiche' && !ui.draft) { if (id && get(id)) ui.draft = { ...get(id) }; else { location.replace('#/ajouter'); return; } }
  const shown = name === 'livre' && get(id);
  const news = shown?.series && shown.volume != null && loadSeries(shown);
  const pages = { '': home, livres: library, ajouter: add, prets: loansPage, acheter: shopPage, stats: statsPage, reglages: settings, fiche: form, livre: () => book(id), bilan: () => story(Number(id)) };
  view.innerHTML = (pages[name] || home)();
  const tab = { livre: 'livres', prets: 'livres', acheter: 'livres', fiche: 'ajouter' }[name] ?? name;
  $('#tabs').innerHTML = put(TABS.map(([p, i, t]) => h`<a href="#/${p}" ${tab === p ? h`aria-current="page"` : ''}>${icon(i)}<span>${t}</span></a>`));
  $('#tabs').hidden = name === 'bilan'; if (name !== 'bilan') tale = null;
  dressPage(name, id);
  if (last !== location.hash) { last = location.hash; scrollTo(0, 0); }
  if (shown) showSynopsis(shown);
  if (name === '') { refreshFound(); dressPicks(); }
  if (['', 'livres', 'livre', 'acheter'].includes(name)) tidySeries();
  if (shown?.series && shown.volume != null) {
    // Seul le bloc de la série est repeint : un avis en cours de saisie est gardé.
    Promise.resolve(news).then((news) => { const el = $('#serie'); if (news && el && route().id === id && get(id)) { el.innerHTML = put(seriesBlock(get(id))); learnTints(); } });
  }
}
addEventListener('hashchange', () => {
  if (location.hash === last) return; // déjà affiché, par exemple au retour depuis le widget
  if (sheet.open) closeSheet(); if (route().name !== 'fiche') ui.draft = null; ui.fil = null; render(); });
// Une autre fenêtre de l'appli a enregistré : on reprend sa version pour ne pas l'écraser.
addEventListener('storage', (e) => { if (e.key === 'lecture:v1' && e.newValue) { try { Object.assign(state, emptyState(), readBackup(e.newValue)); render(); } catch { /* ignoré */ } } });
// Appelées par l'appli Android : retour au premier plan, et bouton Retour.
window.lectureResume = () => { const { name, id } = route(); if ((syncWidget() || name === 'reglages' || (name === 'livre' && get(id)?.loan?.remind)) && !sheet.open && name !== 'fiche') render(); }; // Réglages montre l'autorisation de notifier
window.lectureBack = () => { if (sheet.open) { closeSheet(); return true; } if (tale?.step) { storyTo(tale.step - 1); return true; } return false; };
prunePhotos();
syncWidget();
render();
if (native.watches && navigator.onLine) native.checkReleases(); // ne demande rien si c'est trop tôt
backupSoon(); // rattrape ce qui n'a pas été confié la dernière fois
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
