import test from 'node:test';
import assert from 'node:assert/strict';
import { coverQueries, sameBook, sharper } from '../js/couv.js';

const hp = { title: 'Harry Potter à l’école des sorciers', series: 'Harry Potter', volume: 1, authors: ['J. K. Rowling'] };
const zero = { title: 'Contact zéro', series: 'Republic Commando', volume: 1, authors: ['Karen Traviss'] };
const thrawn = { title: 'Thrawn : Trahison', series: 'Thrawn', volume: 3, authors: ['Timothy Zahn'] };
const dream = { title: 'Dreamland, tome 3', series: 'Dreamland', volume: 3, authors: ['Reno Lemaire'] };
const is = (b, title, volume) => sameBook(b, { title, volume });

test('reconnaît les éditions du même livre', () => {
  assert.ok(is(hp, 'Harry Potter a L\'ecole Des Sorciers'));
  assert.ok(is(zero, 'Star Wars - Republic commando - tome 01 : Contact zéro'));
  assert.ok(is(thrawn, 'Star Wars - numéro 174 Thrawn Trahison'));
  assert.ok(is({ ...zero, title: 'Ordre 66', volume: 4 }, 'Star Wars Republic Commando - Tome 4 Ordre 66'));
  assert.ok(is(dream, 'Dreamland T03')); assert.ok(is(dream, 'Dreamland 3')); assert.ok(!is(dream, 'Dreamland 13')); assert.ok(is(dream, 'Dreamland Dreamland', 3));
});
test('écarte les autres tomes et les coffrets', () => {
  assert.ok(!is(hp, 'Harry Potter et la chambre des secrets'));
  assert.ok(!is(hp, 'Coffret en 4 volumes : Tome 1, Harry Potter à l\'école des sorciers'));
  assert.ok(!is(thrawn, 'Star Wars - Thrawn tome 2 : Alliances'));
  assert.ok(!is(thrawn, 'Star Wars : Thrawn L Ascendance tome 03 : Moindre mal'));
  assert.ok(!is(dream, 'Dreamland T08')); assert.ok(!is(dream, 'Dreamland Chapitre 1')); assert.ok(!is(dream, 'Dreamland', 8));
});
test('un numéro de tome propre à Mat ne cache pas le bon titre', () => {
  assert.ok(is({ title: 'La Lumière des Jedi', series: 'La Haute République', volume: 4 }, 'Star Wars - La Haute République - tome 1 : La lumière des Jedi'));
});
test('livre sans série, et premier tome du même nom que la série', () => {
  assert.ok(is({ title: 'Star Wars : Dark Plagueis', series: '', volume: null }, 'Dark Plagueis'));
  assert.ok(is({ title: 'Dune', series: 'Dune', volume: 1 }, 'Dune')); assert.ok(!is({ title: 'Dune', series: 'Dune', volume: 1 }, 'Le Messie de Dune'));
});
test('demandes et taille d’image', () => {
  assert.deepEqual(coverQueries(thrawn), [{ title: 'Thrawn Trahison', author: 'Zahn' }, { title: 'Thrawn tome 3', author: 'Zahn' }]);
  assert.deepEqual(coverQueries(dream), [{ title: 'Dreamland tome 3', author: 'Lemaire' }]);
  assert.deepEqual(coverQueries({ title: '', series: '', authors: [] }), []);
  assert.equal(sharper('https://books.google.com/books/content?id=a&zoom=1'), 'https://books.google.com/books/content?id=a&zoom=1&fife=w400');
  assert.equal(sharper(''), '');
});
