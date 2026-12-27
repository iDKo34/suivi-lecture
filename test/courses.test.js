import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const mk = (o) => L.cleanBook({ title: 'X', copies: { papier: true }, ...o });
const tome = (volume, papier = true, more = {}) => mk({ id: `t${volume}`, series: 'Dreamland', volume, copies: { papier, ...more } });

test('les numéros de tomes se lisent en clair', () => {
  assert.equal(L.ranges([3, 1, 2, 20, 2]), '1 à 3 et 20');
  assert.equal(L.ranges([1, 2]), '1 et 2'); assert.equal(L.ranges([1, 3, 5, 6, 7]), '1, 3 et 5 à 7'); assert.equal(L.ranges([]), '');
  assert.equal(L.ownedText([tome(1), tome(2, false)]), 'Tu as le tome 1'); assert.equal(L.ownedText([tome(2, false)]), 'Tu n’as encore aucun tome');
});
test('la liste montre les quatre derniers tomes possédés, puis ceux à trouver', () => {
  const books = [...Array(20)].map((_, i) => tome(i + 1)).concat(tome(21, false), tome(22, false), mk({ id: 'seul', copies: { papier: false } }), mk({ id: 'e', copies: { papier: true, epub: false } }));
  const l = L.shopping(books);
  assert.equal(l.left, 3);
  assert.deepEqual(l.series[0].cells.map((c) => `${c.book.volume}${c.state}`), ['17eu', '18eu', '19eu', '20eu', '21acheter', '22acheter']);
  assert.deepEqual([l.lone.map((x) => x.book.id), l.epub.map((b) => b.id)], [['seul'], ['e']]);
});
test('un tome acheté aujourd’hui reste à sa place, la série aussi', () => {
  const books = [tome(1), tome(2)];
  assert.equal(L.shopping(books).series.length, 0);
  const l = L.shopping(books, ['t2']);
  assert.equal(l.left, 0); assert.deepEqual(l.series[0].cells.map((c) => c.state), ['eu', 'achete']);
});
test('la réponse au scan regarde le papier, pas l’epub', () => {
  assert.deepEqual([mk({ copies: { papier: true } }), mk({ copies: { papier: false, epub: true } }), mk({ copies: { epub: true } })].map(L.verdict), ['deja', 'liste', 'epub']);
});
