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
    if (max < 0.12 || d < 0.08) continue;
    const h = (60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360;
    const bin = bins[Math.floor(h / 15) % 24]; const a = (h * Math.PI) / 180;
    // Compte aussi la saturation : un motif vif l'emporte sur un fond pâle ou sur la lumière jaune d'une photo
    // d'intérieur, et un grand fond sombre mais coloré garde son poids.
    const w = d * (d / max);
    bin.w += w; bin.x += w * Math.cos(a); bin.y += w * Math.sin(a); bin.s += w * (d / max); weight += w;
  }
  if (!count || weight / count < 0.001) return { h: 220, s: 0.05 };
  // Une teinte à cheval sur deux familles compte avec ses voisines.
  const near = (i) => [bins[(i + 23) % 24], bins[i], bins[(i + 1) % 24]];
  const score = (i) => near(i).reduce((t, b, j) => t + b.w * (j === 1 ? 1 : 0.5), 0);
  const best = bins.reduce((top, _, i) => (score(i) > score(top) ? i : top), 0);
  const sum = near(best).reduce((t, b) => ({ w: t.w + b.w, x: t.x + b.x, y: t.y + b.y, s: t.s + b.s }));
  return { h: Math.round((Math.atan2(sum.y, sum.x) * 180) / Math.PI + 360) % 360, s: Math.round(Math.min(1, sum.s / sum.w) * 100) / 100 };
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
const RULE = 2; // à augmenter quand `dominant` change : les images gardées sur le téléphone sont relues
for (const k of Object.keys(known)) if (k.startsWith('photo:') && known[k].v !== RULE) delete known[k];
const asked = new Set();

const byName = (name) => { const [h, s] = HUES[[...name].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 9973, 7) % HUES.length]; return { h, s }; };
export const tint = (url, name) => shades((url && known[url]) || byName(name));

/** Lit la couleur d'une couverture une seule fois. Sans réseau ou sans permission du site, la couleur du nom reste. */
export async function learn(url, src = url) {
  const local = src.startsWith('data:'); // image gardée sur le téléphone : ni réseau ni permission
  if (!src || known[url] || asked.has(url) || (!local && !navigator.onLine)) return false;
  asked.add(url);
  try {
    let img;
    if (local) { img = new Image(); img.src = src; await img.decode(); } else {
      const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!res.ok) return false;
      img = await createImageBitmap(await res.blob());
    }
    if (img.width < 10) return false; // image vide renvoyée quand la couverture n'existe pas
    const c = document.createElement('canvas'); c.width = 32; c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 32, 48);
    known[url] = { ...dominant(ctx.getImageData(0, 0, 32, 48).data), v: RULE };
    const keys = Object.keys(known); if (keys.length > MAX) delete known[keys[0]];
    try { localStorage.setItem(KEY, JSON.stringify(known)); } catch { /* simple cache */ }
    return true;
  } catch { if (local) asked.delete(url); return false; }
}
