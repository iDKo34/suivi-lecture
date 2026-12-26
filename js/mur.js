// L'image du bilan : le mur de couvertures d'une année, dessiné pour être partagé ou enregistré.
import { wall } from './bilan.js';
import { label } from './logic.js';

const W = 1080; const H = 1920; const PAD = 61;
const font = (weight, size) => `${weight} ${size}px Figtree, system-ui, sans-serif`;

/** Coupe un texte en lignes qui tiennent dans `width` ; la dernière finit par « … » s'il en reste. */
export function wrap(measure, text, width, max) {
  const lines = []; let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (!line || measure(next) <= width) line = next; else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  const cut = (s, end) => { let t = s; while (t && measure(t + end) > width) t = t.slice(0, -1).trimEnd(); return t + end; };
  const kept = lines.slice(0, max).map((l) => (measure(l) > width ? cut(l, '…') : l));
  if (lines.length > max) kept[max - 1] = cut(lines[max - 1], '…');
  return kept;
}
/** Écrit sur une ligne, en réduisant le texte s'il le faut. */
function fit(ctx, text, x, y, width, weight, size) {
  let s = size; ctx.font = font(weight, s);
  while (ctx.measureText(text).width > width && s > size * 0.6) { s -= 1; ctx.font = font(weight, s); }
  ctx.fillText(wrap((t) => ctx.measureText(t).width, text, width, 1)[0], x, y);
}

/** Une couverture sans image lisible : son dos coloré, son titre et son auteur, comme dans l'appli. */
function drawn(ctx, book, spine, { x, y, w, h }) {
  ctx.fillStyle = spine; ctx.fillRect(x, y, w, h);
  const shine = ctx.createLinearGradient(x, y, x + w * 0.5, y + h * 0.6);
  shine.addColorStop(0, 'rgb(255 255 255 / .13)'); shine.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = shine; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgb(0 0 0 / .28)'; ctx.fillRect(x, y, w * 0.05, h);
  const size = Math.max(13, w * 0.125); const left = x + w * 0.13; const room = w * 0.8;
  const measure = (t) => ctx.measureText(t).width;
  ctx.fillStyle = '#fff'; ctx.font = font(650, size);
  wrap(measure, label(book), room, 5).forEach((l, i) => ctx.fillText(l, left, y + size * (1.5 + i * 1.18)));
  if (w < 160 || !book.authors[0]) return;
  ctx.font = font(500, size * 0.74); ctx.fillStyle = 'rgb(255 255 255 / .85)';
  const lines = wrap(measure, book.authors[0], room, 2);
  lines.forEach((l, i) => ctx.fillText(l, left, y + h - size * (0.8 + (lines.length - 1 - i) * 0.9)));
}
function picture(ctx, img, { x, y, w, h }) {
  const k = Math.max(w / img.width, h / img.height); const sw = w / k; const sh = h / k;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * Dessine l'image. `texts` : { count, pages, who, loved } déjà rédigés ; `load(book)` renvoie une image lisible ou null ;
 * `spine(book)` la couleur d'une couverture dessinée. Renvoie { canvas, missing }, `missing` comptant les couvertures introuvables.
 */
export async function drawWall(review, texts, load, spine) {
  const first = review.loved; const books = [...first, ...review.books.filter((b) => !first.includes(b))];
  const { height, cells } = wall(books.length, W);
  const [images] = await Promise.all([
    Promise.all(cells.map((_, i) => load(books[i]).catch(() => null))),
    ...[500, 650, 700, 800].map((n) => document.fonts.load(font(n, 40), 'Été…').catch(() => null)),
  ]);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#111113'; ctx.fillRect(0, 0, W, H);
  cells.forEach((cell, i) => {
    ctx.save(); ctx.beginPath(); ctx.rect(cell.x, cell.y, cell.w, cell.h); ctx.clip();
    if (images[i]) picture(ctx, images[i], cell); else drawn(ctx, books[i], spine(books[i]), cell);
    ctx.restore();
  });
  const measure = (t) => ctx.measureText(t).width; const room = W - PAD * 2;
  ctx.font = font(500, 47); const loved = texts.loved ? wrap(measure, texts.loved, room, 2) : [];
  // Le bloc de texte est centré dans la place qui reste sous le mur.
  const block = 194 + 122 + (loved.length ? 26 + loved.length * 60 : 0); let y = height + (H - height - block) / 2 + 194;
  ctx.fillStyle = '#fff'; ctx.font = font(800, 272);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '-13px';
  ctx.fillText(String(review.year), PAD - 11, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  ctx.textAlign = 'right';
  const facts = [texts.count, texts.pages].filter(Boolean);
  facts.forEach((t, i) => fit(ctx, t, W - PAD, y - (facts.length - 1 - i) * 63, 330, 700, 53));
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffc98a'; y += 122;
  fit(ctx, texts.who, PAD, y, room, 700, 61);
  ctx.fillStyle = '#d6d6da'; ctx.font = font(500, 47);
  loved.forEach((l, i) => ctx.fillText(l, PAD, y + 26 + 50 + i * 60));
  return { canvas, missing: books.slice(0, cells.length).filter((b, i) => b.cover && !images[i]).length };
}
