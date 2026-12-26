import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as K from '../js/kobo.js';
import { cleanBook } from '../js/logic.js';

const NOW = Date.UTC(2026, 11, 26, 20);
const DAY = 86400000;
const mk = (o) => cleanBook({ title: 'X', addedAt: NOW - 90 * DAY, updatedAt: NOW - 30 * DAY, ...o }, NOW);
const row = (o) => ({ ContentID: `file:///mnt/onboard/${o.Title}.epub`, ReadStatus: 1, ___PercentRead: 40, DateLastRead: '2026-12-25T21:00:00Z', ...o });
const one = (o) => K.koboBooks([row(o)])[0];

test('fiche de la liseuse : titre, tome, auteurs, dates', () => {
  const k = one({ Title: 'Berserk, tome 3', Attribution: 'Miura, Kentaro' });
  assert.deepEqual([k.series, k.volume, k.authors, k.status, k.pct], ['Berserk', 3, ['Kentaro Miura'], 'encours', 40]);
  assert.equal(one({ Title: 'La Tour', Series: 'Le Trône de fer', SeriesNumber: '2.0' }).volume, 2);
  assert.deepEqual(K.koboAuthors('Terry Pratchett & Neil Gaiman'), ['Terry Pratchett', 'Neil Gaiman']);
  assert.equal(K.koboDate('2026-01-15 14:30:00.000'), Date.UTC(2026, 0, 15, 14, 30));
  assert.equal(K.koboDate('1970-01-01T00:00:00Z'), null);
  assert.equal(one({ Title: '', ContentID: 'file:///mnt/onboard/Dune_messiah.kepub.epub' }).title, 'Dune messiah');
});
test('rapprochement avec les fiches', () => {
  const dune = mk({ title: 'Dune', authors: ['Frank Herbert'], series: 'Dune', volume: 1 });
  assert.equal(K.likeness(one({ Title: 'Dune', Attribution: 'Frank Herbert' }), dune), 2);
  assert.equal(K.likeness(one({ Title: 'Dune', Attribution: 'Autre Personne' }), dune), 0);
  assert.equal(K.likeness(one({ Title: 'Le Messie de Dune', Attribution: 'Frank Herbert', Series: 'Dune', SeriesNumber: '2' }), dune), 0);
  assert.equal(K.likeness(one({ Title: 'Dune - Frank Herbert', Attribution: 'Frank Herbert' }), dune), 1);
  assert.equal(K.likeness(one({ Title: 'Autre titre' }), mk({ kobo: 'file:///mnt/onboard/Autre titre.epub' })), 4);
});
test('avancer une fiche : pourcentage, pages, début et fin', () => {
  const k = one({ Title: 'Dune' });
  const pct = K.advance(mk({ status: 'encours', unit: 'pct', pct: 10 }), k, NOW);
  assert.deepEqual([pct.pct, pct.updatedAt, pct.kobo], [40, k.readAt, k.id]);
  assert.equal(K.advance(pct, k, NOW), pct, 'un second import ne change rien');
  const pages = K.advance(mk({ status: 'encours', pages: 301, page: 5 }), k, NOW);
  assert.deepEqual([pages.unit, pages.page], ['pages', 120]);
  assert.equal(K.advance(pages, k, NOW), pages);
  const begun = K.advance(mk({ status: 'alire' }), k, NOW);
  assert.deepEqual([begun.status, begun.pct, begun.startedAt], ['encours', 40, k.readAt]);
  const end = one({ Title: 'Dune', ReadStatus: 2, ___PercentRead: 100, LastTimeFinishedReading: '2026-12-20T10:00:00Z' });
  const done = K.advance(pct, end, NOW);
  assert.deepEqual([done.status, done.finishedAt], ['lu', Date.UTC(2026, 11, 20, 10)]);
  assert.equal(K.advance(done, end, NOW), done);
  assert.equal(cleanBook(done, NOW).kobo, k.id, 'le lien survit à une sauvegarde');
});
test('ce qui est coché d’office', () => {
  const books = [mk({ id: 'a', title: 'Dune', status: 'encours', unit: 'pct', pct: 10 }), mk({ id: 'b', title: 'Fondation', status: 'encours', unit: 'pct', pct: 80 }),
    mk({ id: 'c', title: 'Saga', status: 'encours', unit: 'pct', pct: 40 }), mk({ id: 'd', title: 'Monster', status: 'lu', finishedAt: NOW })];
  const list = K.koboBooks([row({ Title: 'Dune' }), row({ Title: 'Fondation' }), row({ Title: 'Saga' }), row({ Title: 'Monster', ___PercentRead: 97 }),
    row({ Title: 'Neuf' }), row({ Title: 'Vieux', ReadStatus: 2 }), row({ Title: 'Fermé', ReadStatus: 0 })]);
  const p = K.plan(list, books, NOW);
  assert.deepEqual(Object.fromEntries(p.rows.map((r) => [r.k.raw, [r.target, r.on]])), { Dune: ['a', true], Fondation: ['b', false], Neuf: [null, true], Vieux: [null, false] });
  assert.deepEqual([p.same, p.closed], [2, 1]);
});
test('deux fiches possibles : à confirmer', () => {
  const p = K.plan(K.koboBooks([row({ Title: 'Dune' })]), [mk({ id: 'a', title: 'Dune' }), mk({ id: 'b', title: 'Dune', authors: ['Kevin'] })], NOW);
  assert.deepEqual([p.rows[0].sure, p.rows[0].on], [false, false]);
});
test('lecture d’une base, même en mode journal à part et sans toutes les colonnes', async () => {
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', readFileSync('vendor/sql-wasm.js', 'utf8'))(mod, mod.exports, (n) => process.getBuiltinModule(n), 'vendor');
  const { Database } = await mod.exports({ wasmBinary: readFileSync('vendor/sql-wasm.wasm') });
  const path = join(tmpdir(), `kobo-${process.pid}.sqlite`);
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE content (ContentID TEXT, ContentType TEXT, BookID TEXT, Title TEXT, Attribution TEXT, ReadStatus INTEGER, ___PercentRead INTEGER, DateLastRead TEXT);
    INSERT INTO content VALUES ('file:///mnt/onboard/Dune.epub', '6', NULL, 'Dune', 'Frank Herbert', 1, 57, '2026-12-25T21:00:00Z'),
      ('file:///mnt/onboard/Dune.epub#(3)ch3.xhtml', '9', 'file:///mnt/onboard/Dune.epub', 'ch3', NULL, 1, 12, NULL),
      ('0a1b-conseil', '6', NULL, 'Conseil de la boutique', 'X', 0, 0, NULL);`);
  db.close();
  const bytes = new Uint8Array(readFileSync(path));
  assert.equal(bytes[18], 2);
  const rows = K.readRows(Database, bytes);
  assert.deepEqual(rows.map((r) => [r.Title, r.___PercentRead]), [['Dune', 57]]);
  assert.throws(() => K.readRows(Database, new TextEncoder().encode('{"books":[]} pas une base')), /KoboReader\.sqlite/);
});
