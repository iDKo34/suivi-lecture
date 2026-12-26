import test from 'node:test';
import assert from 'node:assert/strict';
import { dominant, neutral, shades, hex } from '../js/teinte.js';

const px = (...runs) => runs.flatMap(([n, r, g, b]) => Array.from({ length: n }, () => [r, g, b, 255]).flat());

test('couleur dominante', () => {
  const orange = dominant(px([60, 217, 138, 61], [30, 20, 20, 20], [10, 30, 80, 200]));
  assert.ok(orange.h > 20 && orange.h < 40, String(orange.h));
  const red = dominant(px([50, 200, 20, 30], [50, 200, 40, 20]));
  assert.ok(red.h < 15 || red.h > 345, 'le rouge ne se perd pas au passage de 360 à 0');
  assert.ok(dominant(px([90, 250, 250, 250], [10, 0, 0, 0])).s < 0.1, 'une couverture grise reste grise');
  assert.ok(dominant([]).s < 0.1);
});

const lum = (css) => {
  const [h, s, l] = css.match(/[\d.]+/g).map(Number); const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n) => { const k = (n + h / 30) % 12; const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(0) + 0.7152 * f(8) + 0.0722 * f(4);
};
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
test('le texte reste lisible sur toutes les teintes', () => {
  for (let h = 0; h < 360; h += 10) for (const s of [0, 0.3, 0.6, 1]) {
    const t = shades({ h, s });
    for (const [bg, fg] of [[t.deep, 1], [t.spine, 1], [t.deep, lum(t.pale)], [t.light, lum(t.on)]]) assert.ok(ratio(lum(bg), fg) >= 4.5, `${h} ${s} ${bg}`);
    assert.ok(ratio(lum(t.light), lum('0 0 11%')) >= 4.5);
  }
});
test('couleurs en hexadécimal pour le widget', () => {
  assert.equal(hex('hsl(0 100% 50%)'), '#ff0000');
  assert.equal(hex('hsl(210 50% 40%)'), '#336699');
  assert.equal(hex('hsl(220 0% 0%)'), '#000000');
});
test('la couleur la plus présente l’emporte, et un petit motif vif donne sa couleur à une couverture noire ou pâle', () => {
  const mix = (back, spot, share) => Uint8ClampedArray.from(Array.from({ length: 1000 }, (_, i) => [...(i < share * 1000 ? spot : back), 255]).flat());
  const gold = dominant(mix([14, 13, 14], [190, 150, 60], 0.02)); assert.ok(gold.h > 30 && gold.h < 55 && gold.s > 0.5);
  const blue = dominant(mix([225, 205, 170], [30, 70, 140], 0.25)); assert.ok(blue.h > 200 && blue.h < 230);
  // « Lever de soleil sur la moisson » : fond violet sombre, grand motif doré.
  const violet = dominant(mix([62, 38, 88], [205, 160, 50], 0.3)); assert.ok(violet.h > 255 && violet.h < 285, String(violet.h));
  assert.ok(dominant(mix([14, 13, 14], [230, 230, 228], 0.2)).s < 0.1, 'le noir et blanc reste gris');
});
test('photo sous une lampe : la couverture garde sa couleur', () => {
  // Fond noir, titre blanc, motif violet, comme « Lever de soleil sur la moisson ».
  const cover = [[600, 0, 0, 0], [80, 255, 255, 255], [180, 150, 25, 140]]; const h = (runs) => dominant(neutral(px(...runs))).h;
  const lamp = cover.map(([n, r, g, b]) => [n, 55 + r * 0.75, 38 + g * 0.62, 22 + b * 0.4]);
  assert.ok(h(cover) > 290 && h(cover) < 320, String(h(cover))); assert.ok(h(lamp) > 290 && h(lamp) < 320, String(h(lamp)));
  assert.ok(Math.abs(h([[700, 62, 38, 88], [200, 205, 160, 50]]) - 269) < 5, 'sans noir ni blanc, rien ne change');
  const red = h([[600, 150, 20, 20], [200, 60, 8, 6], [100, 240, 200, 160]]); assert.ok(red < 12 || red > 348, String(red));
});
