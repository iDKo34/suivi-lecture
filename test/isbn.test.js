import test from 'node:test';
import assert from 'node:assert/strict';
import { isbn10, isbn13, pickBnf, pickTome } from '../js/bnf.js';
import { mergeIsbn, seriesName } from '../js/api.js';
import { changes, corrections, untangle } from '../js/verif.js';
import { KINDS, cleanBook, label } from '../js/logic.js';

/** Une notice réduite, écrite comme celles de la BnF : { 200: { a: 'Titre' } }. */
const notice = (fields, ark = 'ark:/12148/cb1') => `<mxc:record format="UNIMARC" id="${ark}" type="Bibliographic">${fields.map(([tag, subs]) =>
  `<mxc:datafield tag="${tag}" ind1=" " ind2=" ">${Object.entries(subs).map(([c, v]) => `<mxc:subfield code="${c}">${v}</mxc:subfield>`).join('')}</mxc:datafield>`).join('')}</mxc:record>`;
const it = (title, authors, more = {}) => ({ title, subtitle: '', authors, kind: 'roman', genres: [], exact: true, ...more });
const at = (b) => `${b.series || '-'} ${b.volume ?? '?'} ${b.title}`;

test('ISBN à 10 et 13 chiffres', () => {
  assert.equal(isbn10('9782070368228'), '207036822X'); assert.equal(isbn13('207036822X'), '9782070368228');
  assert.equal(isbn10('9791028136680'), ''); assert.equal(isbn13('9791028136680'), '9791028136680');
});
test('BnF : le tome vient de la série, jamais du numéro de collection', () => {
  const naruto = notice([['010', { a: '978-2-505-00097-6' }], ['101', { a: 'fre', c: 'jpn' }], ['200', { a: 'Naruto', h: '29' }], ['215', { a: '1 vol. (192 p.)' }],
    ['461', { t: 'Naruto', v: '29' }], ['608', { a: 'Bandes dessinées' }], ['700', { a: 'Kishimoto', b: 'Masashi' }]]);
  const b = pickBnf(naruto, '9782505000976');
  assert.deepEqual([b.series, b.volume, b.kind, b.pages, b.authors], ['Naruto', 29, 'manga', 192, ['Masashi Kishimoto']]);
  const folio = notice([['010', { a: '2-07-036822-X' }], ['200', { a: '1984' }], ['215', { a: '438 p.' }], ['225', { a: 'Folio', v: '822' }], ['700', { a: 'Orwell', b: 'George' }]]);
  assert.deepEqual([pickBnf(folio, '9782070368228').series, pickBnf(folio, '9782070368228').volume], ['', null], 'trouvé par son ancien numéro');
  assert.equal(pickBnf(folio, '9782505000976'), null, 'une notice voisine n’est pas prise');
  assert.equal(pickBnf(notice([['010', { a: '9782505000976' }], ['200', { a: '\u0098L\'\u009cépée &amp; moi' }]]), '9782505000976').title, 'L\'épée & moi');
  const box = notice([['010', { a: '9782505000976' }], ['200', { a: 'Coffret' }], ['461', { t: 'Naruto', v: '1-3' }]]);
  assert.equal(pickBnf(box, '9782505000976').volume, null);
  assert.equal(pickTome(naruto, 'naruto', 29).pages, 192); assert.equal(pickTome(naruto, 'Naruto', 3), null);
});
test('Google nomme tous les tomes comme la série : le vrai tome vient d’ailleurs, ou reste à préciser', () => {
  const g = [it('Fullmetal alchemist', ['Hiromu Arakawa'])];
  assert.equal(at(mergeIsbn('9782351420188', { google: g, ol: [it('Fullmetal Alchemist, tome 2', ['Hiromu Arakawa'])] })), 'Fullmetal Alchemist 2 Fullmetal Alchemist, tome 2');
  const alone = mergeIsbn('9782351420188', { google: g });
  assert.equal(at(alone), 'Fullmetal Alchemist ? Fullmetal Alchemist'); assert.equal(alone.check, 'tome');
  assert.equal(at(mergeIsbn('9782266320542', { google: [it('Dune', ['Frank Herbert'])] })), 'Dune 1 Dune');
  assert.equal(at(mergeIsbn('9782803607457', { google: [it('Aaricia', ['Jean Van Hamme'])], ol: [it('Thorgal, tome 14', ['Jean Van Hamme'])] })), 'Thorgal 14 Aaricia');
  assert.equal(at(mergeIsbn('9782205051995', { google: [it('Blacksad', ['Juan Díaz Canales'], { subtitle: 'Arctic-nation' })] })), 'Blacksad 2 Arctic-Nation');
});
test('un résultat approchant ne remplace pas le livre scanné', () => {
  const wrong = it('Der Schutz des Schwächeren im Recht', ['Quelqu’un'], { exact: false });
  assert.equal(mergeIsbn('9782803636785', { google: [wrong], ol: [it('Berserkers', ['Yann'])] }).title, 'Berserkers');
  assert.equal(mergeIsbn('9782803636785', { google: [wrong] }).check, 'livre'); assert.equal(mergeIsbn('9782803636785', {}), null);
});
test('Star Wars : une seule série par cycle, sans faux auteurs', () => {
  const k = ['Karen Traviss']; const one = (o) => at(mergeIsbn('9782265085138', o));
  assert.equal(one({ google: [it('Star Wars - Republic commando - tome 01 : Contact zéro', k)] }), 'Republic Commando 1 Contact zéro');
  assert.equal(one({ google: [it('Star Wars Republic Commando - Tome 3 True colors', k)] }), 'Republic Commando 3 True Colors');
  assert.equal(one({ google: [it('Republic commando', k, { subtitle: 'Triple Zéro' })] }), 'Republic Commando 2 Triple zéro');
  assert.deepEqual(mergeIsbn('9782265086548', { google: [it('Republic Commando', ['Anonimo', ...k], { subtitle: 'True Colors' })] }).authors, k);
  assert.deepEqual(mergeIsbn('9782070643028', { ol: [it('Harry Potter à l\'école des sorciers', ['J. K. Rowling', 'Jean-François Ménard'])] }).authors, ['J. K. Rowling']);
  assert.equal(at(mergeIsbn('9782266324984', { google: [it('La chute de l\'étoile', ['Claudia Gray'])] })), 'La Haute République 5 La Chute de l’étoile');
  assert.equal(seriesName('Marvel Zombies'), 'Marvel Zombies'); assert.equal(seriesName('Star Wars'), 'Star Wars');
  assert.equal(seriesName('Le cycle de Dune', ['Frank Herbert']), 'Dune');
});
test('vérification : propose le nécessaire et garde les choix de l’utilisateur', () => {
  const b = (o) => cleanBook({ id: o.title, ...o });
  const mine = b({ title: 'Dreamland, tome 4', series: 'Dreamland', volume: 4, status: 'lu', rating: 5, cover: 'photo:abc' });
  const f = { title: 'Coma', series: 'Dreamland', volume: 4, authors: ['Reno Lemaire'], kind: 'manga', pages: 200, cover: 'https://x/y' };
  assert.deepEqual(corrections(mine, f), { authors: ['Reno Lemaire'], kind: 'manga', pages: 200, page: 200 }, 'titre, tome et photo gardés');
  assert.equal(corrections(b({ title: 'A', authors: ['Z'], pages: 100 }), { title: 'A', authors: ['Z'], kind: 'roman', pages: 103 }), null);
  assert.equal(corrections(b({ title: 'A' }), { title: 'B', authors: ['Z'], check: 'livre' }), null);
  assert.equal(corrections(b({ title: 'Neuromancien', series: 'Sprawl', volume: 1, authors: ['W'] }), { title: 'Neuromancien', series: '', volume: null, authors: ['W'], kind: 'roman' }), null);
  assert.deepEqual(corrections(b({ title: 'BD', kind: 'bd', authors: ['A', 'B'] }), { title: 'BD', authors: ['A'], kind: 'bd' }), null, 'un dessinateur n’est pas retiré');
  const t = b({ title: 'Le Trône de Fer', series: 'Le Trône de fer, intégrale', volume: 1, authors: ['M'] });
  const p = corrections(t, { title: label({ series: 'Le Trône de fer', volume: 1 }), series: 'Le Trône de fer', volume: 1, authors: ['M'], kind: 'roman' });
  assert.deepEqual(changes(t, p, KINDS), [{ what: 'Série', from: 'Le Trône de fer, intégrale, tome 1', to: 'Le Trône de fer, tome 1' }]);
  const x = b({ title: 'X', series: 'S', volume: 2 }); const y = b({ title: 'Y' });
  assert.deepEqual(untangle([{ id: 'Y', patch: { series: 'S', volume: 2, pages: 9 } }], [x, y])[0].patch, { pages: 9 }, 'pas deux tomes 2');
});
