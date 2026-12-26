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
export const pinWidget = () => bridge.pinWidget();
