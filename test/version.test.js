import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SITE, DATE, newer } from '../js/version.js';

test('la version affichée et celle du cache avancent ensemble', () => {
  assert.equal(readFileSync(new URL('../sw.js', import.meta.url), 'utf8').match(/lecture-shell-v(\d+)/)[1], String(SITE));
  assert.ok(!Number.isNaN(Date.parse(DATE)));
});
test('compare les versions de l’appli Android', () => {
  assert.ok(newer('1.10', '1.9')); assert.ok(newer('2.0', '1.6')); assert.ok(!newer('1.6', '1.6')); assert.ok(!newer('1.5', '1.6'));
});
