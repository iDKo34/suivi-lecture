// La couleur dominante d'une couverture habille l'écran, le dos du livre et les boutons.
const KEY = 'lecture:teintes';
const MAX = 500;
const HUES = [[152, 0.3], [268, 0.32], [18, 0.42], [206, 0.4], [44, 0.42], [340, 0.34], [184, 0.38], [232, 0.4]];

/** Pixels RGBA → { h, s } : la famille de couleurs la plus présente, les gris et les tons pâles comptant peu. */
export function dominant(data) {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, x: 0, y: 0, s: 0 }));
  let weight = 0; let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] / 255; const g = data[i + 1] / 255; const b = data[i + 2] / 255;
    const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
    count += 1;
    if (max < 0.12 || d < 0.05) continue;
    const h = (60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
    const bin = bins[Math.floor(h / 15) % 24]; const a = (h * Math.PI) / 180;
    // C'est la place occupée qui compte : au-delà d'une saturation franche, un doré vif ne pèse pas plus qu'un violet
    // sombre. Les tons pâles et presque noirs, fonds ou lumière d'une photo, pèsent peu.
    const w = Math.min(1, Math.max(0, (d / max - 0.2) / 0.3)) * Math.min(1, (max - 0.12) / 0.25);
    bin.w += w; bin.x += w * Math.cos(a); bin.y += w * Math.sin(a); bin.s += w * (d / max); weight += w;
  }
  if (!count || weight / count < 0.008) return { h: 220, s: 0.05 };
  // Une teinte à cheval sur deux familles compte avec ses voisines.
  const near = (i) => [bins[(i + 23) % 24], bins[i], bins[(i + 1) % 24]];
  const score = (i) => near(i).reduce((t, b, j) => t + b.w * (j === 1 ? 1 : 0.5), 0);
  const best = bins.reduce((top, _, i) => (score(i) > score(top) ? i : top), 0);
  const sum = near(best).reduce((t, b) => ({ w: t.w + b.w, x: t.x + b.x, y: t.y + b.y, s: t.s + b.s }));
  return { h: Math.round((Math.atan2(sum.y, sum.x) * 180) / Math.PI + 360) % 360, s: Math.round(Math.min(1, sum.s / sum.w) * 100) / 100 };
}

/** Retire d'une photo la lumière jaune d'une lampe : le noir et le blanc de la couverture servent de repères. */
export function neutral(data) {
  const px = []; for (let i = 0; i < data.length; i += 4) px.push([data[i], data[i + 1], data[i + 2]]);
  px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  const mean = (list) => [0, 1, 2].map((c) => list.reduce((t, p) => t + p[c], 0) / (list.length || 1));
  const n = Math.ceil(px.length * 0.04); const warm = ([r, g, b]) => r >= g && g >= b;
  // Un repère franchement coloré, ou dans une teinte froide, est une vraie couleur : on n'y touche pas.
  const low = mean(px.slice(0, n)); const black = warm(low) && low[0] < 80 ? low : [0, 0, 0];
  const high = mean(px.slice(-n)).map((v, c) => v - black[c]);
  const gain = warm(high) && high[0] > 90 && high[2] > high[0] * 0.4 ? high.map((v) => high[0] / v) : [1, 1, 1];
  return Uint8ClampedArray.from(data, (v, i) => (i % 4 === 3 ? v : (v - black[i % 4]) * gain[i % 4]));
}

/** Clartés fixes : le texte reste lisible quelle que soit la couverture. */
export function shades({ h, s }) {
  const pc = (n) => `${Math.round(n * 100)}%`;
  const deep = Math.min(0.55, s * 0.75);
  return {
    deep: `hsl(${h} ${pc(deep)} 23%)`, dark: `hsl(${h} ${pc(deep)} 14%)`, spine: `hsl(${h} ${pc(Math.min(0.5, s * 0.75))} 29%)`,
    light: `hsl(${h} ${pc(Math.min(0.72, s * 1.2))} 78%)`, pale: `hsl(${h} ${pc(Math.min(0.5, s))} 86%)`, on: `hsl(${h} ${pc(deep)} 11%)`,
  };
}

/** « hsl(h s% l%) » → « #rrggbb », pour le widget Android qui ne lit pas hsl. */
export function hex(css) {
  const [h, s, l] = css.match(/[\d.]+/g).map(Number); const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const part = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${part(0)}${part(8)}${part(4)}`;
}

let known = {};
try { known = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* simple cache */ }
const RULE = 3; // à augmenter quand `dominant` change : chaque couverture est relue une fois, sa couleur d'avant servant d'ici là
const asked = new Set();

const byName = (name) => { const [h, s] = HUES[[...name].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 9973, 7) % HUES.length]; return { h, s }; };
export const tint = (url, name) => shades((url && known[url]) || byName(name));

/** Google et la BnF n'autorisent pas la lecture de leurs images : leur couleur se prend sur la même couverture ailleurs (`src`). */
export const unreadable = (url) => /^https:\/\/(?:books\.google|catalogue\.bnf)\./.test(url);
export const learned = (url) => known[url]?.v === RULE;

/** Lit la couleur d'une couverture une seule fois. Sans réseau ou sans permission du site, la couleur du nom reste. */
export async function learn(url, src = url, photo = src.startsWith('data:')) {
  const local = src.startsWith('data:'); // image gardée sur le téléphone : ni réseau ni permission
  if (!src || learned(url) || asked.has(src) || unreadable(src) || (!local && !navigator.onLine)) return false;
  asked.add(src);
  try {
    let img;
    if (local) { img = new Image(); img.src = src; await img.decode(); } else {
      const res = await fetch(src, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return false;
      img = await createImageBitmap(await res.blob());
    }
    if (img.width < 10) return false; // image vide renvoyée quand la couverture n'existe pas
    const c = document.createElement('canvas'); c.width = 32; c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 32, 48);
    const { data } = ctx.getImageData(0, 0, 32, 48);
    known[url] = { ...dominant(photo ? neutral(data) : data), v: RULE };
    const keys = Object.keys(known); if (keys.length > MAX) delete known[keys[0]];
    try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* simple cache */ }
    return true;
  } catch { if (local) asked.delete(src); return false; }
}
