// La version en ligne. À chaque mise en ligne : augmenter SITE ici et dans sw.js (un test compare les deux) et changer DATE ; APK seulement avec un nouvel APK.
export const SITE = 28;
export const DATE = '2026-12-27';
export const APK = '1.8';

/** Vrai si la version `a` (« 1.10 ») est plus récente que `b` (« 1.9 »). */
export function newer(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split('.').map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** La version publiée, lue sur le réseau ; échoue sans connexion. L'adresse unique évite les copies gardées par le téléphone (voir sw.js). */
export async function online() {
  const late = new Promise((_, ko) => { setTimeout(() => ko(new Error('délai')), 12000); });
  const { SITE: site, APK: apk } = await Promise.race([import(`./version.js?verif=${Date.now()}`), late]);
  return { site, apk };
}

/** Installe les fichiers de la nouvelle version ; échoue s'ils n'ont pas pu être téléchargés. La page doit ensuite être rechargée. */
export async function install() {
  const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return;
  await reg.update();
  const w = reg.installing || reg.waiting; if (!w) return; // déjà installée en arrière-plan
  await new Promise((ok, ko) => {
    const look = () => { if (w.state === 'activated') ok(); else if (w.state === 'redundant') ko(new Error('installation')); };
    w.addEventListener('statechange', look); look(); setTimeout(() => ko(new Error('délai')), 60000);
  });
}
