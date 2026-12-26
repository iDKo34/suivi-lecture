import test from 'node:test';
import assert from 'node:assert/strict';
import { listed, builtin } from '../js/api.js';

const at = (title, ...authors) => { const r = listed({ title, authors }); return r && `${r.series} ${r.volume}`; };
test('séries reconnues sans réseau', () => {
  const hg = (t) => at(t, 'Suzanne Collins');
  for (const [t, v] of [['Hunger Games', 1], ['The Hunger Games', 1], ['Hunger Games 2', 2], ['Hunger Games III', 3], ['L\'embrasement', 2], ['La révolte', 3],
    ['Hunger Games - La ballade du serpent et de l\'oiseau chanteur', 4], ['Hunger Games : Lever de soleil sur la moisson', 5]]) assert.equal(hg(t), `Hunger Games ${v}`, t);
  assert.equal(at('Hunger Games'), 'Hunger Games 1', 'auteur absent du catalogue');
  assert.equal(at('Le Dernier Voeu', 'Andrzej Sapkowski'), 'Le Sorceleur 1');
  assert.equal(at('Star Wars - Thrawn : Trahison', 'Timothy Zahn'), 'Thrawn 3');
  assert.equal(at('Naruto', 'Masashi Kishimoto'), 'Naruto 1');
  assert.equal(at('La Serpe d\'or', 'René Goscinny'), 'Astérix 2');
});
test('ni les intégrales, ni les livres dérivés, ni les homonymes', () => {
  assert.equal(at('Hunger Games - Intégrale', 'Suzanne Collins'), null);
  assert.equal(at('Le Seigneur des anneaux', 'J. R. R. Tolkien'), null);
  assert.equal(at('La Révolte', 'Quelqu’un Autre'), null); assert.equal(at('La Révolte'), null);
  assert.equal(at('Hunger Games', 'Kate Egan'), null); assert.equal(at('1984', 'George Orwell'), null);
  assert.equal(at('Shining', 'Stephen King'), null);
});
test('les tomes viennent avec leurs titres français', () => {
  assert.deepEqual(builtin({ series: 'Hunger Games', authors: ['Suzanne Collins'] }).tomes.map((t) => t.volume), [1, 2, 3, 4, 5]);
  assert.equal(builtin({ series: 'Hunger Games', authors: ['Suzanne Collins'] }).tomes[2].title, 'La Révolte');
});
