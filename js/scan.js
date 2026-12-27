import { validIsbn } from './logic.js';

function loadZxing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  return new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'vendor/zxing.min.js';
    s.onload = () => ok(window.ZXing); s.onerror = () => ko(new Error('lecteur'));
    document.head.append(s);
  });
}

/** Lecteur natif quand le téléphone en a un, sinon ZXing (iPhone, Firefox). */
async function makeReader() {
  if ('BarcodeDetector' in window) {
    const formats = await window.BarcodeDetector.getSupportedFormats().catch(() => []);
    if (formats.includes('ean_13')) {
      const det = new window.BarcodeDetector({ formats: ['ean_13'] });
      return async (video) => (await det.detect(video)).map((c) => c.rawValue);
    }
  }
  const Z = await loadZxing();
  const reader = new Z.MultiFormatReader();
  reader.setHints(new Map([[Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13]], [Z.DecodeHintType.TRY_HARDER, true]]));
  const canvas = document.createElement('canvas');
  return async (video) => {
    const scale = Math.min(1, 960 / video.videoWidth);
    canvas.width = video.videoWidth * scale; canvas.height = video.videoHeight * scale;
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const src = new Z.HTMLCanvasElementLuminanceSource(canvas);
      return [reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(src))).getText()];
    } catch { return []; }
  };
}

/** Certains téléphones n'annoncent le flash qu'un instant après l'ouverture de la caméra. */
async function findTorch(track, live, onTorch) {
  for (let i = 0; i < 8 && live(); i++) {
    if (track?.getCapabilities?.().torch) { onTorch((on) => track.applyConstraints({ advanced: [{ torch: on }] })); return; }
    await new Promise((ok) => { setTimeout(ok, 250); });
  }
}

/**
 * Démarre la caméra ; `onIsbn` est appelé une seule fois, `onOther` si le code vu n'est pas celui d'un livre. Renvoie la fonction d'arrêt.
 * `keep` : la caméra reste ouverte et `onIsbn` est appelé à chaque nouveau livre.
 * `onTorch` : appelé si la caméra a un flash, avec la fonction qui l'allume ou l'éteint ; il s'éteint avec la caméra.
 */
export async function startScan(video, onIsbn, onOther = () => {}, { keep = false, onTorch = () => {} } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('camera');
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false,
  });
  let live = true; let timer; let seen = ''; let given = '';
  const stop = () => { live = false; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  try {
    video.srcObject = stream;
    await video.play();
    findTorch(stream.getVideoTracks()[0], () => live, onTorch);
    const read = await makeReader();
    const tick = async () => {
      if (!live) return;
      const codes = video.videoWidth ? await read(video).catch(() => []) : [];
      if (!live) return;
      const isbn = codes.map(validIsbn).find(Boolean);
      // Deux lectures identiques de suite : une image floue peut donner un autre code valide.
      if (isbn && isbn === seen && isbn !== given) { given = isbn; if (!keep) stop(); onIsbn(isbn); if (!keep) return; }
      if (isbn || codes.length) seen = isbn || '';
      if (!isbn && codes.length) onOther();
      timer = setTimeout(tick, 180);
    };
    tick();
  } catch (e) { stop(); throw e; }
  return stop;
}
