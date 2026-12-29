// Pont avec l'appli Android (dossier android/). Dans un navigateur, rien de tout ça n'existe.
const bridge = globalThis.LectureNative;
export const isNative = !!bridge;

export const publish = (books) => bridge?.publish(JSON.stringify(books));
/** Donne au widget l'image d'une couverture photographiée ; une appli plus ancienne que la 1.3 garde la couverture dessinée. */
export const sharePhoto = (ref, data) => { if (bridge?.keepPhoto && data && !bridge.hasPhoto(ref)) bridge.keepPhoto(ref, data); };
export function takePending() {
  try { return JSON.parse(bridge?.takePending() || '[]'); } catch { return []; }
}
/** Les séances du minuteur du widget, à partir de la version 1.7. */
export function takeSessions() {
  try { return JSON.parse(bridge?.takeSessions?.() || '[]'); } catch { return []; }
}
export const timesReading = !!bridge?.takeSessions;
export const saveFile = (name, text, type) => bridge.saveFile(name, text, type);
export const openUrl = (url) => (bridge ? bridge.openUrl(url) : window.open(url, '_blank', 'noopener'));
/** L'appli Android lit elle-même la Kobo branchée, à partir de la version 1.4 ; sa réponse arrive dans `window.lectureKobo`. */
export const readsKobo = !!bridge?.openKobo;
export const koboKnown = () => bridge.koboKnown();
export const openKobo = (columns, where, choose) => bridge.openKobo(JSON.stringify(columns), where, choose);
/** Des epub prêtés à la Kobo sur le wifi, à partir de la version 1.9 (Sender.java) ; l'état arrive dans `window.lectureSend`. */
export const sendsBooks = !!bridge?.openSend;
export const openSend = () => bridge.openSend();
export const stopSend = () => bridge.stopSend();
/** L'image du bilan : à partir de la version 1.5, l'appli Android la partage ou l'ajoute à la galerie. */
export const sendsImage = !!bridge?.sendImage;
export const sendImage = (name, data, share) => bridge.sendImage(name, data, share);
/** Une couverture qu'un site n'autorise pas à lire dans la page : l'appli Android la télécharge. Renvoie « data:… » ou ''. */
const waiting = new Map();
if (bridge?.fetchImage) globalThis.lectureImage = (url, data) => { waiting.get(url)?.(data); waiting.delete(url); };
export const fetchImage = (url) => (bridge?.fetchImage ? new Promise((ok) => {
  waiting.set(url, ok); setTimeout(() => { if (waiting.delete(url)) ok(''); }, 25000); bridge.fetchImage(url);
}) : Promise.resolve(''));
/** Le rappel de lecture : à partir de la version 1.6, l'appli Android envoie elle-même la notification. */
export const reminds = !!bridge?.setReminder;
export const setReminder = ({ time, days }) => { if (reminds) bridge.setReminder(time, JSON.stringify(days)); };
/** « off », « on », ou « blocked » quand Android refuse les notifications. */
export const reminderState = () => bridge.reminderState();
export const enableReminder = (on) => bridge.enableReminder(on);
export const tryReminder = () => bridge.tryReminder();
export const notificationSettings = () => bridge.notificationSettings();
/** Des notifications à une date précise : à partir de la version 1.8, voir Notices.java. */
export const notifies = !!bridge?.setNotices;
export const setNotices = (group, list) => { if (notifies) bridge.setNotices(group, JSON.stringify(list)); };
export function takeNoticeActs() {
  try { return JSON.parse(bridge?.takeNoticeActs?.() || '[]'); } catch { return []; }
}
export const noticesAllowed = (group) => bridge.noticesAllowed(group);
export const askNotify = () => bridge.askNotify();
/** La sauvegarde automatique : à partir de la version 1.7. Réponse dans `window.lectureBackup` après le choix du fichier et après un envoi. */
export const backsUp = !!bridge?.openBackup;
export const backupState = () => JSON.parse(bridge.backupState());
export const openBackup = (text) => bridge.openBackup(text);
export const keepBackup = (text) => bridge.keepBackup(text);
export const backupNow = () => bridge.backupNow();
export const stopBackup = () => bridge.stopBackup();
/** Les nouveaux tomes, cherchés par l'appli Android à partir de la version 1.8. Réponse dans `window.lectureReleases`. */
export const watches = !!bridge?.watchSeries;
export const watchSeries = (list) => bridge.watchSeries(JSON.stringify(list));
export const releases = () => JSON.parse(bridge.releases());
export const checkReleases = () => bridge.checkReleases();
/** Version installée de l'appli Android. Jusqu'à la 1.6 elle ne la donne pas : on la déduit de ce qu'elle sait faire. */
export const version = () => (bridge?.version ? bridge.version() : reminds ? '1.6' : sendsImage ? '1.5' : readsKobo ? '1.4' : '1.3');
export const pinWidget = () => bridge.pinWidget();
