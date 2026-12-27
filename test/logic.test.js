import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { CATALOG } from '../js/catalog.js';

const NOW = new Date(2026, 5, 15, 12).getTime();
const mk = (o) => L.cleanBook({ title: 'X', ...o }, NOW);
const opts = { now: NOW };

test('titres de tomes', () => {
  assert.deepEqual(L.parseTitle('One Piece, tome 3 : Une vérité'), { series: 'One Piece', volume: 3, title: 'Une vérité' });
  assert.equal(L.parseTitle('Naruto - Tome 12').volume, 12);
  assert.equal(L.parseTitle('Berserk T07').volume, 7);
  assert.equal(L.parseTitle('Saga Vol. 2').series, 'Saga');
  assert.equal(L.parseTitle('Blacksad (Tome 1) - Quelque part').title, 'Quelque part');
  assert.equal(L.parseTitle("L'Assassin royal, tome IV").volume, 4);
  assert.equal(L.parseTitle('Berserk - Tome, tome 1').series, 'Berserk');
  assert.equal(L.parseTitle('Vinland Saga (1)').volume, 1);
  assert.equal(L.parseTitle('BLACKSAD 03').volume, 3);
  assert.equal(L.parseTitle('One Piece - Édition originale, tome 1').series, 'One Piece');
  assert.equal(L.parseTitle('Dune - Collector').title, 'Dune');
  assert.equal(L.parseTitle("L' Empereur-dieu de Dune").title, "L'Empereur-dieu de Dune");
  for (const t of ['1984', 'Fahrenheit 451', 'Le Tome perdu', 'Terminator 2', 'Vol de nuit']) assert.equal(L.parseTitle(t).volume, null, t);
});
test('ISBN', () => {
  assert.equal(L.validIsbn('978-2-07-061275-8'), '9782070612758');
  assert.equal(L.validIsbn('9782070612759'), null);
  assert.equal(L.validIsbn('3017620422003'), null, 'un EAN alimentaire est refusé');
  assert.equal(L.validIsbn('080442957X'), '080442957X');
});
test('la suite de la série : connue, inconnue, terminée, en cours', () => {
  const s = (books, totals) => L.nextInSeries(L.seriesMap(books).get('monster'), totals);
  const t = (v, status, o) => mk({ series: 'Monster', volume: v, status, kind: 'manga', ...o });
  assert.equal(s([t(1, 'lu'), t(2, 'alire')]).item.volume, 2);
  assert.equal(s([t(1, 'lu'), t(2, 'alire')]).known, true);
  assert.equal(s([t(1, 'lu')]).known, false);
  assert.equal(s([t(18, 'lu')], { monster: 18 }), null);
  assert.equal(s([t(1, 'lu'), t(2, 'encours')]).item.volume, 3);
  assert.equal(s([t(1, 'lu'), t(2, 'abandonne')]), null);
  assert.equal(s([t(1, 'alire')]), null);
});
test('la liste du catalogue donne le titre du tome suivant et arrête une série finie', () => {
  const hp = (v, status) => mk({ series: 'Harry Potter', volume: v, status });
  const lists = { 'harry potter': { closed: true, tomes: [1, 2].map((volume) => ({ volume, title: `Titre ${volume}`, cover: '' })) } };
  const next = (books, l = lists) => L.nextInSeries(L.seriesMap(books).get('harry potter'), {}, l);
  assert.equal(next([hp(1, 'encours')]).item.title, 'Titre 2');
  assert.equal(next([hp(2, 'lu')]), null);
  assert.equal(next([hp(2, 'lu')], {}).item.volume, 3);
});
test('la suite directe passe en premier : lecture en cours, puis dernière série finie', () => {
  const day = 86400000;
  const books = [
    mk({ series: 'Dune', volume: 1, status: 'encours' }),
    mk({ series: 'Monster', volume: 1, kind: 'manga', status: 'lu', rating: 5, finishedAt: NOW - day }),
    mk({ series: 'Saga', volume: 1, kind: 'comic', status: 'lu', rating: 3, finishedAt: NOW }),
    mk({ title: 'Pile', genres: ['Fantasy'] }),
  ];
  const first = (b) => L.recommend({ books: b, catalog: CATALOG }, opts)[0];
  assert.equal(L.label(first(books).item), 'Dune, tome 2'); assert.match(first(books).reason, /lecture en cours/);
  assert.equal(L.label(first(books.slice(1)).item), 'Saga, tome 2', 'la plus récente avant la mieux notée');
});
test('série de cent tomes : seuls les voisins sont montrés', () => {
  const tomes = Array.from({ length: 100 }, (_, i) => ({ volume: i + 1 }));
  const v = L.missingTomes([mk({ series: 'One Piece', volume: 50 })], { tomes }).map((t) => t.volume);
  assert.equal(v[0], 47); assert.equal(v.at(-1), 60); assert.ok(!v.includes(50));
});
test('série sans numéros, reconnue par les titres', () => {
  const w = (title, year, editions = 10) => ({ title, year, editions });
  const zahn = [w('Star Wars - Thrawn', 2017), w('Star Wars - Thrawn - Treason', 2019), w('Star Wars - Thrawn - Alliances', 2018), w('Thrawn', 2024, 2),
    w('Star Wars - Thrawn Ascendancy - Chaos Rising', 2020), w('Star Wars - Thrawn Ascendancy - Greater Good', 2020), w('Thrawn Trilogy Boxed Set', 2022)];
  assert.deepEqual(L.tomesFromTitles('Thrawn', zahn).map((t) => `${t.volume} ${t.title}`), ['1 Thrawn', '2 Alliances', '3 Treason']);
  assert.deepEqual(L.tomesFromTitles('Thrawn Ascendancy', zahn), [], 'même année : ordre inconnu');
  assert.deepEqual(L.tomesFromTitles('Sapiens', [w('Sapiens', 2011), w('Sapiens : le jeu', 2020, 1)]), []);
  assert.deepEqual(L.titleParts('Star Wars : Thrawn'), ['Thrawn']); assert.deepEqual(L.titleParts('Star Wars'), ['Star Wars']);
});
test('trois choix de sources différentes, chacun avec sa raison', () => {
  const books = [
    mk({ title: 'Dune', authors: ['Frank Herbert'], genres: ['Science-fiction'], status: 'lu', rating: 5, finishedAt: NOW }),
    mk({ title: 'T1', series: 'Monster', volume: 1, kind: 'manga', status: 'lu', rating: 4 }),
    mk({ title: 'Le Messie de Dune', authors: ['Frank Herbert'], genres: ['Science-fiction'] }),
    mk({ title: 'Autre', genres: ['Romance'] }),
  ];
  const r = L.recommend({ books, catalog: CATALOG }, opts);
  assert.deepEqual(r.map((p) => p.source).sort(), ['decouverte', 'pile', 'suite']);
  assert.ok(r.every((p) => p.reason.length > 10));
  const pile = r.find((p) => p.source === 'pile');
  assert.equal(pile.item.title, 'Le Messie de Dune');
  assert.match(pile.reason, /Du même auteur que «\u00a0Dune\u00a0», noté 5 étoiles/);
});
test('fin de livre : le tome suivant passe en premier', () => {
  const done = mk({ series: 'Saga', volume: 1, kind: 'comic', status: 'lu', rating: 3 });
  const books = [done, mk({ series: 'Monster', volume: 1, status: 'lu', rating: 5 }), mk({ series: 'Monster', volume: 2 })];
  const r = L.recommend({ books, catalog: CATALOG }, { after: done, ...opts });
  assert.equal(r[0].item.series, 'Saga'); assert.equal(r[0].item.volume, 2); assert.equal(r.length, 3);
});
test('on ne propose ni tome sauté, ni série mal aimée, ni livre écarté', () => {
  const books = [mk({ series: 'A', volume: 1 }), mk({ series: 'A', volume: 2 }), mk({ series: 'B', volume: 1, status: 'lu', rating: 1 }), mk({ series: 'B', volume: 2 }),
    mk({ series: 'C', volume: 1, status: 'abandonne' }), mk({ series: 'C', volume: 2 })];
  const got = L.recommend({ books }, opts).map((p) => `${p.item.series}${p.item.volume}`);
  assert.deepEqual(got, ['A1']);
  assert.deepEqual(L.recommend({ books, dismissed: { [L.bookKey(books[0])]: NOW + 1 } }, opts), []);
});
test('un genre abandonné recule, un livre déjà là n’est pas redécouvert', () => {
  const books = [mk({ title: 'H', genres: ['Horreur'], status: 'abandonne' }), mk({ title: 'P', genres: ['Policier'], status: 'lu', rating: 5 }), mk({ title: 'Shining' })];
  const r = L.recommend({ books, catalog: CATALOG }, { ...opts, count: 60 }).filter((p) => p.source === 'decouverte');
  assert.ok(!r.some((p) => p.item.title === 'Shining'));
  assert.ok(r[0].item.genres.includes('Policier'));
});
test('bibliothèque vide : trois découvertes', () => assert.equal(L.recommend({ books: [], catalog: CATALOG }, opts).length, 3));
test('les envies : chacune ses livres, sans envie vide', () => {
  const books = [mk({ title: 'Dune', authors: ['Frank Herbert'], genres: ['Science-fiction'], status: 'lu', rating: 5 }),
    mk({ series: 'Monster', volume: 1, kind: 'manga', genres: ['Policier'], status: 'lu', rating: 4 }), mk({ series: 'Monster', volume: 2, kind: 'manga', genres: ['Policier'] }),
    mk({ title: 'Pavé', pages: 900 }), mk({ title: 'Mince', pages: 120 })];
  const all = L.recommend({ books, catalog: CATALOG }, { ...opts, count: Infinity });
  const by = Object.fromEntries(L.moods(all, books).map((m) => [m.key, m]));
  const names = (k) => by[k].list.map((p) => L.label(p.item));
  assert.equal(new Set(names('tout')).size, all.length);
  assert.deepEqual(by.tout.list.slice(0, 3).map((p) => p.source), ['pile', 'decouverte', 'suite']);
  assert.ok(names('court').includes('Mince') && names('court').includes('Monster, tome 2') && !names('court').includes('Pavé'));
  assert.ok(!names('court').includes('Hypérion'), 'un roman sans nombre de pages n’est pas annoncé court');
  assert.equal(by.comme.name, 'Comme Dune');
  assert.ok(by.comme.list.every((p) => p.item.genres.includes('Science-fiction') && /«\u00a0Dune\u00a0»/.test(p.reason)));
  assert.deepEqual(names('series'), ['Monster, tome 2']);
  assert.deepEqual(names('pile').sort(), ['Mince', 'Monster, tome 2', 'Pavé']);
  assert.ok(by.nouveau.list.every((p) => !p.known));
  assert.deepEqual(L.moods(L.recommend({ books: [mk({ title: 'Seul', pages: 400 })] }, opts), []).map((m) => m.key), ['tout', 'pile']);
  assert.deepEqual(L.moods([], []), []);
});
test('statuts et dates', () => {
  const b = mk({ pages: 200 }); const c = L.withStatus(b, 'encours', NOW); const d = L.withStatus({ ...c, page: 50 }, 'lu', NOW + 5);
  assert.equal(L.progress({ ...c, page: 50 }), 25); assert.equal(d.page, 200); assert.equal(d.finishedAt, NOW + 5); assert.equal(d.startedAt, NOW);
  assert.equal(L.withStatus(d, 'encours', NOW + 9).page, 0);
});
test('statistiques et objectif', () => {
  const s = L.stats([mk({ status: 'lu', finishedAt: NOW, pages: 100, rating: 4 }), mk({ status: 'lu', finishedAt: new Date(2025, 1, 1).getTime() }), mk({})], 2026);
  assert.equal(s.count, 1); assert.equal(s.months[5], 1); assert.equal(s.pages, 100); assert.equal(s.average, 4);
  assert.equal(L.goalPace(12, 0, new Date(2026, 6, 2)), -5); assert.equal(L.goalPace(12, 8, new Date(2026, 6, 2)), 2);
});
test('rappel : prochain jour choisi, récurrence', () => {
  const r = L.reminder({ time: '21:30', days: [1, 3] }, new Date(2026, 11, 26, 18));
  assert.match(r.ics, /DTSTART:20261228T213000\r\n/); assert.match(r.ics, /BYDAY=MO,WE/); assert.match(r.google, /recur=RRULE/);
  assert.match(L.reminder({ time: '21:00', days: [6] }, new Date(2026, 11, 26, 22)).ics, /DTSTART:20270102T210000/);
});
test('sauvegarde : aller-retour, fichiers abîmés ou hostiles', () => {
  const st = { ...L.emptyState(), books: [mk({ title: 'Été', rating: 5, review: 'Top', status: 'lu', finishedAt: NOW })], goals: { 2026: 20 } };
  assert.deepEqual(L.readBackup(JSON.stringify(st)), st);
  assert.throws(() => L.readBackup('oups')); assert.throws(() => L.readBackup('{"a":1}'));
  const bad = L.readBackup('{"books":[null,{"title":5,"cover":"javascript:alert(1)","id":"\\"><img>","rating":99,"status":"zz","authors":[{}]}]}');
  assert.equal(bad.books.length, 2); assert.equal(bad.books[1].cover, ''); assert.equal(bad.books[1].status, 'alire'); assert.doesNotMatch(bad.books[1].id, /[<>"]/);
});
test('widget : livres publiés et avancées reprises', () => {
  const books = [mk({ title: 'A', id: 'a', status: 'encours', pages: 100, page: 10 }), mk({ title: 'B', id: 'b' }), mk({ title: 'C', id: 'c', status: 'encours', unit: 'pct', pct: 5 })];
  assert.deepEqual(L.widgetBooks(books).map((b) => b.id), ['a', 'c']);
  const at = NOW + 1000;
  assert.equal(L.applyWidget(books, [{ id: 'a', unit: 'pages', value: 20, at }, { id: 'a', unit: 'pages', value: 400, at: at + 1 }, { id: 'b', unit: 'pages', value: 3, at }, { id: 'c', unit: 'pct', value: 9, at }, null, { id: 'c', value: 'x', at }]), true);
  assert.equal(books[0].page, 100); assert.equal(books[0].status, 'encours'); assert.equal(books[1].page, 0); assert.equal(books[2].pct, 9);
  assert.equal(L.applyWidget(books, [{ id: 'a', unit: 'pages', value: 1, at: NOW }]), false, 'une avancée plus vieille que la fiche est ignorée');
});
test('minuteur : séances reprises, vitesse et temps restant', () => {
  const books = [mk({ title: 'A', id: 'a', status: 'encours', pages: 612, page: 230 }), mk({ title: 'B', id: 'b', status: 'lu', pages: 200, page: 200 }), mk({ title: 'C', id: 'c', status: 'encours', unit: 'pct', pct: 50, pages: 300 })];
  const all = []; const days = []; const s = { id: 'a', unit: 'pages', from: 214, to: 230, sec: 1440, at: NOW };
  assert.equal(L.applySessions(all, books, [s, { ...s, id: 'b', from: 180, to: null }, { ...s, id: 'zz' }, { ...s, sec: 20 }, null], days), true);
  assert.deepEqual(all.map((x) => [x.id, x.to]), [['a', 230], ['b', 200]]); assert.equal(days.length, 1);
  const t = L.bookTime(all, books[0]);
  assert.equal(t.rate, 40); assert.equal(L.about(t.left), '9\u00a0h\u00a030');
  assert.equal(L.bookTime(all, books[1]).left, 0, 'un livre fini n’a plus de temps restant');
  L.applySessions(all, books, [{ ...s, id: 'c', from: 100, to: 130, sec: 3600 }, { ...s, id: 'c', from: 50, to: 50 }]);
  const c = L.bookTime(all, books[2]);
  assert.equal(Math.round(c.rate), 10, 'pages converties en pourcentage'); assert.equal(c.count, 2); assert.equal(c.sec, 3600, 'une séance sans avancer ne ralentit pas');
  assert.equal(L.bookTime([{ ...s, sec: 120 }], books[0]).rate, 0, 'trop court pour une vitesse');
  assert.equal(L.yearTime(all, books, new Date(NOW).getFullYear()).count, 4); assert.equal(L.yearTime(all, books, 1999).count, 0);
  assert.deepEqual(L.cleanState({ sessions: all }).sessions, all); assert.deepEqual(L.cleanState({ sessions: [{ id: '<b>', sec: 90 }] }).sessions, []); assert.deepEqual(L.cleanState({}).sessions, []);
  assert.equal(L.duration(3900), '1\u00a0h\u00a005'); assert.equal(L.about(60), '5 min');
});
test('couvertures photographiées : dans la sauvegarde, et rien d’autre', () => {
  const jpg = 'data:image/jpeg;base64,/9j/4AAQ=='; const books = [mk({ title: 'A', cover: 'photo:a-1' }), mk({ title: 'B', cover: 'photo:b' }), mk({ title: 'C', cover: 'photo:"><img>' })];
  assert.deepEqual(books.map((b) => b.cover), ['photo:a-1', 'photo:b', '']);
  const text = JSON.stringify({ ...L.emptyState(), books, photos: { 'photo:a-1': jpg, 'photo:b': 'data:text/html;base64,AAAA', 'photo:autre': jpg } });
  const st = L.readBackup(text);
  assert.equal(st.photos, undefined); assert.deepEqual(L.backupPhotos(text, st.books), { 'photo:a-1': jpg });
  assert.deepEqual(L.backupPhotos('{"books":[]}', st.books), {});
});
test('papier et epub sur une même fiche', () => {
  const both = mk({ copies: { papier: true, epub: false } });
  assert.deepEqual([both.format, both.owned, L.copiesText(both)], ['papier', true, 'papier, epub à acheter']);
  assert.equal(L.copiesText(mk({ copies: { papier: true, epub: true } })), 'papier et epub');
  assert.equal(L.copiesText(mk({ copies: { papier: false, epub: false } })), 'papier et epub, à acheter');
  assert.deepEqual(L.addCopies(both, { epub: true, papier: false }), { papier: true, epub: true }, 'un exemplaire possédé le reste');
  assert.deepEqual(L.addCopies(mk({ format: 'epub' }), { papier: false }), { papier: false, epub: true });
});
test('les anciennes fiches et sauvegardes gardent leur format et leur possession', () => {
  const old = (format, owned) => { const { copies, ...b } = mk({ title: 'Dune', format, owned }); return b; };
  const books = [old('papier', true), old('papier', false), old('epub', true), old('epub', false)].map((b, i) => ({ ...b, id: `b${i}` }));
  const next = L.readBackup(JSON.stringify({ version: 1, books })).books;
  assert.deepEqual(next.map((b) => b.copies), [{ papier: true }, { papier: false }, { epub: true }, { epub: false }]);
  assert.deepEqual(next.map(({ copies, ...b }) => b), books, 'rien d’autre ne change');
  assert.deepEqual(L.readBackup(JSON.stringify({ books: next })).books, next, 'aller et retour');
  assert.deepEqual(mk({ copies: { cd: true, epub: 'oui' }, format: 'epub' }).copies, { epub: true });
  assert.deepEqual(mk({ isbn: '9782070612758', isbns: ['9782070612758', 'faux', '9782266320542'] }).isbns, ['9782266320542']);
});
test('rayons : un livre à deux genres est dans les deux, sans genre à la fin', () => {
  const books = [mk({ title: 'A' }), mk({ title: 'B', genres: ['Policier', 'Horreur'] }), mk({ title: 'C', genres: ['Horreur'] })];
  const r = L.groupBooks(books, (b) => b.genres, 'Sans genre');
  assert.deepEqual(r.map((g) => [g.name, g.books.map((b) => b.title).join('')]), [['Horreur', 'BC'], ['Policier', 'B'], ['Sans genre', 'A']]);
  const same = L.groupBooks([mk({ authors: ['Émile Zola'] }), mk({ authors: ['Emile Zola'] })], (b) => b.authors, 'Sans auteur');
  assert.equal(same.length, 1); assert.equal(same[0].books.length, 2);
});
test('piles : une par série, les livres seuls à part', () => {
  const books = [mk({ title: 'Seul' }), mk({ series: 'Dreamland', volume: 2 }), mk({ series: 'dreamland', volume: 1 }), mk({ title: 'Autre' })].sort(L.bySeries);
  assert.deepEqual(L.pilesOf(books).map((p) => [p.key, p.books.length, p.books[0].volume ?? null]), [['', 1, null], ['dreamland', 2, 1], ['', 1, null]]);
});
test('tomes absents : les trous sont comblés même sans catalogue', () => {
  const own = (...v) => v.map((volume) => mk({ series: 'S', volume }));
  const vols = (...a) => L.absentTomes(...a).map((t) => t.volume);
  assert.deepEqual(vols(own(1, 2, 5), undefined, undefined), [3, 4]);
  assert.deepEqual(vols(own(2), { tomes: [{ volume: 3, title: 'T' }] }, 4), [1, 3, 4]);
  assert.deepEqual(vols(own(50), undefined, 110), [47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60], 'une série de cent tomes ne noie pas les tiens');
  assert.deepEqual(vols(own(1, 2), { tomes: [{ volume: 3, title: '' }] }, 2), []);
});
