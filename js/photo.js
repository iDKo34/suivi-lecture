// Couvertures photographiées ou choisies par Mat. Chacune a sa propre case de stockage,
// hors de la liste des livres : une fiche ne porte que « photo:… ».
import { state } from './store.js';
import { isPhoto, validPhoto, uid } from './logic.js';

const BOX = 'lecture:'; // la case d'une image est « lecture:photo:… »
const W = 400; const H = 600; const MAX = 90000; // caractères, environ 65 Ko par image
const memory = new Map(); // tout ce qui a servi depuis l'ouverture, pour pouvoir annuler

/** Ce qu'un <img> peut afficher : une adresse telle quelle, l'image d'une photo, ou rien. */
export function photoSrc(cover) {
  if (!isPhoto(cover)) return cover || '';
  if (!memory.has(cover)) {
    const saved = localStorage.getItem(BOX + cover);
    if (!validPhoto(saved)) return '';
    memory.set(cover, saved);
  }
  return memory.get(cover);
}
/** Garde l'image en mémoire et renvoie sa référence ; `keepPhoto` l'enregistre pour de bon. */
export function newPhoto(data) { const ref = `photo:${uid()}`; memory.set(ref, data); return ref; }

/** Efface les images qui ne servent plus à aucun livre. */
export function prunePhotos() {
  if (!state.books.length) return; // liste vide ou illisible : on ne jette rien
  const used = new Set(state.books.map((b) => BOX + b.cover));
  Object.keys(localStorage).filter((k) => k.startsWith(`${BOX}photo:`) && !used.has(k)).forEach((k) => localStorage.removeItem(k));
}
/** Enregistre l'image. Renvoie faux si le stockage est plein, même après ménage. */
export function keepPhoto(ref) {
  if (!isPhoto(ref) || !memory.has(ref)) return true;
  const write = () => { try { localStorage.setItem(BOX + ref, memory.get(ref)); return true; } catch { return false; } };
  if (write()) return true;
  prunePhotos();
  return write();
}
export const photosOf = (books) => Object.fromEntries(books.filter((b) => isPhoto(b.cover) && photoSrc(b.cover)).map((b) => [b.cover, photoSrc(b.cover)]));
/** Reprend les images d'une sauvegarde, une fois ses livres en place. Renvoie le nombre d'images qui n'ont pas tenu. */
export function restorePhotos(photos) {
  prunePhotos();
  Object.entries(photos).forEach(([ref, data]) => memory.set(ref, data));
  return Object.keys(photos).filter((ref) => !keepPhoto(ref)).length;
}

export async function openImage(file) {
  const img = new Image(); const url = URL.createObjectURL(file);
  try { img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false,
  });
  const stop = () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try { video.srcObject = stream; await video.play(); return stop; } catch (e) { stop(); throw e; }
}
export function snapshot(video) {
  const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0); return c;
}

/** Place `pic` (image ou canvas) dans le cadre : glisser la déplace, pincer ou `range` la grossit. Renvoie de quoi la découper. */
export function cropper(frame, range, pic) {
  const w = pic.naturalWidth || pic.width; const h = pic.naturalHeight || pic.height;
  const box = frame.getBoundingClientRect(); const fit = Math.max(box.width / w, box.height / h);
  let zoom = 1; let x = (box.width - w * fit) / 2; let y = (box.height - h * fit) / 2;
  const paint = () => {
    const k = fit * zoom;
    x = Math.min(0, Math.max(box.width - w * k, x)); y = Math.min(0, Math.max(box.height - h * k, y));
    pic.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;max-width:none;transform-origin:0 0;transform:translate(${x}px,${y}px) scale(${k})`;
  };
  // Le point (cx, cy) du cadre ne bouge pas pendant le grossissement.
  const zoomTo = (next, cx = box.width / 2, cy = box.height / 2) => {
    const z = Math.min(4, Math.max(1, next)); x = cx - ((cx - x) * z) / zoom; y = cy - ((cy - y) * z) / zoom; zoom = z; range.value = z; paint();
  };
  const fingers = new Map();
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
  frame.onpointerdown = (e) => { frame.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  frame.onpointermove = (e) => {
    const old = fingers.get(e.pointerId); if (!old) return;
    const before = fingers.size === 2 ? spread() : 0;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    x += (e.clientX - old.x) / fingers.size; y += (e.clientY - old.y) / fingers.size;
    if (before) { const [a, b] = [...fingers.values()]; const r = frame.getBoundingClientRect(); zoomTo((zoom * spread()) / before, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); } else paint();
  };
  frame.onpointerup = frame.onpointercancel = (e) => fingers.delete(e.pointerId);
  range.oninput = () => zoomTo(Number(range.value));
  frame.prepend(pic); paint();
  return () => {
    const k = fit * zoom; const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pic, -x / k, -y / k, box.width / k, box.height / k, 0, 0, W, H);
    let data = '';
    for (const q of [0.82, 0.7, 0.55, 0.4]) { data = c.toDataURL('image/jpeg', q); if (data.length <= MAX) break; }
    return data;
  };
}
