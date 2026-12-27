import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX, cleanText, isFrench, pickSynopsis } from '../js/synopsis.js';
import { pickBnf } from '../js/bnf.js';
import { cleanBook } from '../js/logic.js';

const FR = 'Dans une ville sous la pluie, un jeune homme cherche sa sœur et découvre que les habitants cachent un secret.';
const EN = 'In a city under the rain, a young man looks for his sister and finds out that the people of the town hide a secret.';
const o = (title, text = FR, more = {}) => ({ title, text, source: 'Google Books', ...more });

test('texte nettoyé : balises, entités, longueur', () => {
  assert.equal(cleanText('<p><b>Un&nbsp;h&eacute;ros</b> &amp; moi.</p><p>Suite<br>fin &#233;</p>'), 'Un héros & moi.\nSuite\nfin é');
  const long = cleanText('Une phrase. '.repeat(500)); assert.ok(long.length <= MAX && long.endsWith('phrase.'));
});
test('un résumé anglais est écarté', () => {
  assert.equal(isFrench(FR), true); assert.equal(isFrench(EN), false);
  assert.equal(pickSynopsis({ title: 'Dune', series: '', authors: [] }, [o('Dune', EN)]), null);
});
test('le bon livre, sinon le tome 1, jamais un tome au hasard', () => {
  const naruto = { title: 'Naruto, tome 29', series: 'Naruto', volume: 29, kind: 'manga', authors: [] };
  assert.equal(pickSynopsis(naruto, [o('Naruto')]), null, 'tome inconnu');
  assert.equal(pickSynopsis(naruto, [o('Naruto, tome 28')]), null);
  assert.equal(pickSynopsis(naruto, [o('Naruto', FR, { exact: true })]).volume, undefined, 'même ISBN');
  assert.equal(pickSynopsis(naruto, [o('Naruto, tome 1')]).volume, 1);
  const own = pickSynopsis(naruto, [o('Naruto, tome 1'), o('Naruto, tome 29', `${FR} Suite.`)]);
  assert.equal(own.volume, undefined); assert.match(own.text, /Suite/);
  assert.ok(pickSynopsis({ title: 'Dune', series: 'Dune', volume: 1, kind: 'roman', authors: [] }, [o('Dune')]));
});
test('BnF : résumé de la notice ; fiche : résumé écrit à la main gardé', () => {
  const xml = `<mxc:record id="ark:/12148/cb1"><mxc:datafield tag="010"><mxc:subfield code="a">9782505000976</mxc:subfield></mxc:datafield><mxc:datafield tag="200"><mxc:subfield code="a">Livre</mxc:subfield></mxc:datafield><mxc:datafield tag="330"><mxc:subfield code="a">${FR}</mxc:subfield></mxc:datafield></mxc:record>`;
  assert.equal(pickBnf(xml, '9782505000976').summary, FR);
  assert.equal(cleanBook({ title: 'A', synopsis: ' Mon texte ' }).synopsis, 'Mon texte'); assert.ok(!('synopsis' in cleanBook({ title: 'A' })));
});
