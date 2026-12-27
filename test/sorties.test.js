import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanBook, cleanState } from '../js/logic.js';
import { fresh, says, watched } from '../js/sorties.js';

const NOW = new Date(2026, 11, 27, 18).getTime();
const mk = (series, volume, o) => cleanBook({ title: series, series, volume, authors: ['A'], owned: true, status: 'lu', ...o }, NOW);

test('séries suivies : ni abandonnées, ni finies, ni coupées', () => {
  const books = [mk('Blue Lock', 34), mk('Blue Lock', 35), mk('Blue Lock', 37, { owned: false, copies: { papier: false }, status: 'alire' }),
    mk('Naruto', 5), mk('Monster', 18), mk('Bleach', 2, { status: 'abandonne' }), mk('Saga', 3), mk('Dune', 1, { owned: false, copies: { papier: false }, status: 'alire' })];
  const list = watched({ books, totals: { monster: 18 }, quiet: { saga: 1 } }, { 'blue lock': { tomes: [{ volume: 36 }] } }, (b) => ({ over: b.series === 'Naruto', names: ['Blue Lock', 'BL'] }));
  assert.deepEqual(list, [{ key: 'blue lock', names: ['Blue Lock', 'BL'], people: 'A', after: 35, known: 36 }]);
});
test('nouveaux tomes : le premier à sortir d’abord, sans ceux que j’ai ni les anciens', () => {
  const books = [mk('Blue Lock', 35), mk('Thorgal', 43), mk('Thorgal', 44, { owned: false, copies: { papier: false }, status: 'alire' })];
  const list = fresh({ 'blue lock': [{ volume: 35, date: '2026-12-20' }, { volume: 36, date: '2026-12-02' }, { volume: 37, date: '2027-02-03' }], thorgal: [{ volume: 44, date: '2026-12-28' }, { volume: 45, date: '2026-10-01' }], perdue: [{ volume: 1, date: '' }] }, books, NOW);
  assert.deepEqual(list.map((t) => [t.series, t.volume, t.out, !!t.book]), [['Blue Lock', 36, true, false], ['Thorgal', 44, false, true], ['Blue Lock', 37, false, false]]);
  assert.deepEqual(list.map((t) => says(t, NOW)), ['Sorti le 2 décembre', 'Sort demain', 'Sort le 3 février']);
  assert.equal(says({ date: '2027-01-01', out: false }, NOW), 'Sort le 1er janvier');
  assert.equal(says({ date: '2026-12-27', out: true }, NOW), 'Sort aujourd’hui');
  assert.equal(says({ date: '', out: true }, NOW), 'Vient de sortir');
});
test('réglages gardés dans la sauvegarde', () => {
  assert.equal(cleanState({}).alerts, true);
  const s = cleanState({ alerts: false, quiet: { saga: 1, x: 'non' } });
  assert.equal(s.alerts, false); assert.deepEqual(s.quiet, { saga: 1 });
});
