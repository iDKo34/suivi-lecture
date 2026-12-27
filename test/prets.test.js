import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = at(2026, 12, 27);
const mk = (o) => L.cleanBook({ title: 'X', copies: { papier: true }, ...o }, NOW);

test('un prêt survit à la sauvegarde, et tombe si le papier n’est plus possédé', () => {
  const b = mk({ loan: { to: '  Léa   B ', at: at(2026, 11, 2), remind: at(2027, 1, 2, 10) } });
  assert.deepEqual(b.loan, { to: 'Léa B', at: at(2026, 11, 2), remind: at(2027, 1, 2, 10) });
  const back = L.readBackup(JSON.stringify({ books: [b], people: ['Léa', ''] }));
  assert.deepEqual(back.books[0].loan, b.loan); assert.deepEqual(back.people, ['Léa']);
  assert.equal('loan' in L.cleanBook({ ...b, ...L.withCopies({ papier: false }) }), false);
  assert.equal('loan' in mk({ loan: { to: ' ' } }), false);
  assert.deepEqual(L.readBackup('{"books":[]}').people, []);
});
test('rappel dans un mois : même jour, 10 h, sans déborder', () => {
  assert.equal(L.inMonths(1, at(2027, 1, 31)), at(2027, 2, 28, 10));
  assert.equal(L.inMonths(2, NOW), at(2027, 2, 27, 10));
});
test('le carnet réunit une personne écrite de deux façons', () => {
  const books = [mk({ title: 'A', loan: { to: 'Paul', at: 3 } }), mk({ title: 'B', loan: { to: 'Léa', at: 2 } }), mk({ title: 'C', loan: { to: 'lea', at: 5 } }), mk({ title: 'D' })];
  assert.deepEqual(L.loansBy(books).map((p) => [p.name, p.books.map((b) => b.title).join('')]), [['Léa', 'BC'], ['Paul', 'A']]);
});
test('notification : texte, puis Rendu et Dans 1 mois', () => {
  const b = mk({ id: 'b1', series: 'Blacksad', volume: 1, loan: { to: 'Léa', at: at(2026, 11, 2), remind: at(2027, 1, 2, 10) } });
  const c = mk({ id: 'c', loan: { to: 'Paul', at: NOW } });
  const [n, ...none] = L.loanNotices([b, c]);
  assert.equal(none.length, 0); assert.equal(n.title, 'Blacksad, tome 1 est chez Léa'); assert.equal(n.text, 'Prêté depuis 2 mois. Pense à le récupérer.');
  const books = [b, c];
  assert.equal(L.applyNotices(books, [{ group: 'sortie', id: 'c', act: 'rendu' }, { group: 'pret', id: 'parti', act: 'rendu' }]), false);
  assert.equal(L.applyNotices(books, [{ group: 'pret', id: 'b1', act: 'plus', next: 5e12 }, { group: 'pret', id: 'c', act: 'rendu' }]), true);
  assert.equal(b.loan.remind, 5e12); assert.equal('loan' in c, false);
});
test('durées', () => {
  assert.deepEqual([[27, 27], [26, 27], [13, 27]].map(([a, z]) => L.span(at(2026, 12, a), at(2026, 12, z, 9))), ['', '1 jour', '2 semaines']);
  assert.equal(L.span(at(2024, 12, 27), NOW), '2 ans');
});
test('conseils : un livre prêté n’est pas à lire ce soir', () => {
  const read = mk({ series: 'S', volume: 1, status: 'lu', rating: 5, finishedAt: NOW - 1e9 });
  const loan = { to: 'Léa', at: NOW };
  const picks = (books) => L.recommend({ books }, { now: NOW });
  assert.equal(picks([mk({ title: 'Seul', loan })]).length, 0);
  assert.equal(picks([mk({ title: 'Seul', loan, copies: { papier: true, epub: true } })]).length, 1, 'l’epub reste là');
  assert.match(picks([read, mk({ series: 'S', volume: 2, loan })])[0].reason, /Il est chez Léa\.$/);
});
