import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as B from '../js/bilan.js';

const NOW = new Date(2026, 5, 15, 12).getTime(); const DAY = 86400000;
const mk = (o) => L.cleanBook({ title: 'X', status: 'lu', ...o }, NOW);

test('profil : genre le plus lu, aperçu, repli sur le type', () => {
  assert.equal(B.portrait([mk({ status: 'encours' })]), null);
  const sf = { genres: ['Science-fiction'], rating: 3 }; const pol = { genres: ['Policier'], rating: 5, kind: 'manga' };
  const p = B.portrait([mk(sf), mk(sf), mk(sf), mk(pol), mk(pol), mk({ status: 'alire', genres: ['Romance'] })]);
  assert.equal(p.name, 'Pilote du futur'); assert.equal(p.count, 5); assert.equal(p.early, false); assert.equal(p.kind, 'roman');
  assert.deepEqual(p.others.map((o) => o.name), ['Détective']); assert.equal(p.surprise.best, 'Policier');
  const few = B.portrait([mk({ kind: 'bd' })]);
  assert.equal(few.name, 'Bédéphile'); assert.equal(few.early, true); assert.equal(few.noGenre.length, 1); assert.deepEqual(few.habits.map((x) => x.type), ['series']);
  assert.deepEqual(Object.keys(B.PROFILES).sort(), [...L.GENRES].sort());
});
test('goûts : types par genre et par auteur', () => {
  const books = [mk({ genres: ['Policier', 'Horreur'], authors: ['Ana', 'Bob'], kind: 'bd', rating: 4 }), mk({ genres: ['Policier'], authors: ['ana'], kind: 'manga', rating: 5 }), mk({})];
  const [g] = B.byGenre(books); assert.equal(g.name, 'Policier'); assert.deepEqual(g.kinds, [{ kind: 'bd', n: 1 }, { kind: 'manga', n: 1 }]);
  const authors = B.byAuthor(books); assert.equal(authors.length, 1); assert.equal(authors[0].n, 2); assert.equal(B.favourite(books).note, 4.5);
});
test('rythme : pages, durées, records', () => {
  const books = [mk({ pages: 300, startedAt: NOW - 30 * DAY, finishedAt: NOW - 20 * DAY }), mk({ title: 'D’un coup', pages: 900, startedAt: NOW, finishedAt: NOW }), mk({ pages: 100 })];
  const r = B.rhythm(books, 2026, NOW);
  assert.equal(r.count, 2); assert.equal(r.pages, 1200); assert.equal(r.months[4].pages, 300); assert.equal(Math.round(r.perDay), 40);
  assert.deepEqual(r.durations, [{ kind: 'roman', days: 10 }]); assert.equal(r.biggest.pages, 900); assert.equal(r.fastest.speed, 30);
  assert.equal(B.pagesPerDay([books[1]], 0, NOW), null, 'trop peu de recul');
});
test('jours de lecture : widget, série de jours, sauvegarde', () => {
  const days = []; const b = mk({ id: 'a', status: 'encours', pages: 100, page: 10 });
  L.applyWidget([b], [{ id: 'a', unit: 'pages', value: 20, at: NOW + 1 }], days); assert.deepEqual(days, ['2026-06-15']);
  L.applyWidget([b], [{ id: 'a', unit: 'pages', value: 5, at: NOW + DAY }], days); assert.equal(days.length, 1, 'reculer n’est pas lire');
  const { all, ends } = B.readingCalendar(['2026-06-13', '2026-06-12'], [mk({ finishedAt: NOW - DAY })]);
  assert.equal(ends.size, 1); assert.equal(B.streak(all, NOW), 3); assert.equal(B.streak(all, NOW + 2 * DAY), 0);
  assert.deepEqual(L.cleanState({ days: ['2026-06-13', '2026-06-13', '<b>', 4] }).days, ['2026-06-13']); assert.deepEqual(L.cleanState({}).days, []);
});
test('pile et séries', () => {
  const books = [mk({ pages: 400, startedAt: NOW - 40 * DAY, finishedAt: NOW - 5 * DAY }), mk({ status: 'alire', pages: 200, addedAt: NOW - 50 * DAY }), mk({ status: 'alire', owned: false, addedAt: NOW }),
    mk({ series: 'Monster', volume: 1 }), mk({ series: 'Monster', volume: 2, status: 'alire' }), mk({ series: 'Dune', volume: 1 }), mk({ series: 'Ys', volume: 1 })];
  const p = B.pile(books, NOW); assert.equal(p.days, 20); assert.equal(p.unknown, 2); assert.equal(p.toBuy, 1); assert.equal(p.oldest.pages, 200);
  const s = B.seriesProgress(books, { monster: 18, dune: 1 }); assert.equal(s.finished, 1); assert.deepEqual(s.open.map((x) => [x.name, x.done, x.total]), [['Monster', 1, 18], ['Ys', 1, null]]);
});
test('bilan : saison, livres sans date, coups de cœur', () => {
  assert.equal(B.reviewYear(new Date(2026, 11, 26)), 2026); assert.equal(B.reviewYear(new Date(2027, 0, 5)), 2026); assert.equal(B.reviewYear(new Date(2027, 5, 5)), null);
  const books = [mk({ id: 'a', series: 'Monster', volume: 1, rating: 5, pages: 400, finishedAt: NOW - 60 * DAY }), mk({ id: 'b', series: 'Monster', volume: 2, rating: 5, pages: 300, finishedAt: NOW }),
    mk({ id: 'c', rating: 4, readYear: 2026 }), mk({ id: 'd' }), mk({ id: 'e', readYear: 0 }), mk({ id: 'f', status: 'alire' })];
  assert.deepEqual(B.undated(books).map((b) => b.id), ['d']);
  const r = B.yearReview(books, 2026);
  assert.equal(r.count, 3); assert.equal(r.pages, 700); assert.equal(r.unpaged, 1); assert.deepEqual(r.loved.map((b) => b.id), ['b', 'c']); assert.equal(r.topMonth, 3);
  assert.equal(B.yearReview(books, 2025), null); assert.equal(L.stats(books, 2026).count, 3);
  assert.equal(L.stats(books, 2026).months[0], 0, 'un livre sans date n’est dans aucun mois');
  assert.equal(B.rhythm(books, 2026, NOW).months[0].books.length, 0);
  assert.equal(L.cleanBook(books[4]).readYear, 0); assert.equal('readYear' in L.cleanBook({ readYear: '<b>' }), false);
  assert.equal('readYear' in L.withStatus(books[2], 'encours'), false);
  assert.equal(L.yearRead({ ...books[4], finishedAt: NOW }), 2026, 'une vraie date passe devant');
});
test('mur : toutes les couvertures, sans chevauchement ni trou', () => {
  for (let n = 1; n <= 120; n += 1) {
    const { height, cells } = B.wall(n); const area = cells.reduce((t, c) => t + (c.w + 11) * (c.h + 11), 0);
    assert.equal(cells.length, Math.min(n, 108)); assert.ok(height >= 980 && height <= 1330, `${n} : ${height}`);
    assert.ok(Math.abs(area - (1080 + 11) * (height + 11)) < 5, `${n} livres : surface`);
    assert.ok(cells.every((c) => c.x >= -0.01 && c.x + c.w <= 1080.01 && c.y + c.h <= height + 0.01));
  }
});
