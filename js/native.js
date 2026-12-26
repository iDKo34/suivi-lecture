// Pont avec l'appli Android (dossier android/). Dans un navigateur, rien de tout ça n'existe.
const bridge = globalThis.LectureNative;
export const isNative = !!bridge;

export const publish = (books) => bridge?.publish(JSON.stringify(books));
/** Donne au widget l'image d'une couverture photographiée ; une appli plus ancienne que la 1.3 garde la couverture dessinée. */
export const sharePhoto = (ref, data) => { if (bridge?.keepPhoto && data && !bridge.hasPhoto(ref)) bridge.keepPhoto(ref, data); };
export function takePending() {
  try { return JSON.parse(bridge?.takePending() || '[]'); } catch { return []; }
}
export const saveFile = (name, text, type) => bridge.saveFile(name, text, type);
export const openUrl = (url) => (bridge ? bridge.openUrl(url) : window.open(url, '_blank', 'noopener'));
/** L'appli Android lit elle-même la Kobo branchée, à partir de la version 1.4 ; sa réponse arrive dans `window.lectureKobo`. */
export const readsKobo = !!bridge?.openKobo;
export const koboKnown = () => bridge.koboKnown();
export const openKobo = (columns, where, choose) => bridge.openKobo(JSON.stringify(columns), where, choose);
/** L'image du bilan : à partir de la version 1.5, l'appli Android la partage ou l'ajoute à la galerie. */
export const sendsImage = !!bridge?.sendImage;
export const sendImage = (name, data, share) => bridge.sendImage(name, data, share);
/** Une couverture qu'un site n'autorise pas à lire dans la page : l'appli Android la télécharge. Renvoie « data:… » ou ''. */
const waiting = new Map();
if (bridge?.fetchImage) globalThis.lectureImage = (url, data) => { waiting.get(url)?.(data); waiting.delete(url); };
export const fetchImage = (url) => (bridge?.fetchImage ? new Promise((ok) => {
  waiting.set(url, ok); setTimeout(() => { if (waiting.delete(url)) ok(''); }, 25000); bridge.fetchImage(url);
}) : Promise.resolve(''));
export const pinWidget = () => bridge.pinWidget();
