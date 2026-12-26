import { cleanState, emptyState } from './logic.js';

// Préfixe propre à l'appli : toutes les pages d'un même compte GitHub partagent ce stockage.
const KEY = 'lecture:v1';
const PREFS = 'lecture:prefs';
const FOUND = 'lecture:decouvertes';

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

export const state = Object.assign(emptyState(), cleanState(read(KEY)));
export const prefs = { gbKey: '', ...read(PREFS) }; // hors sauvegarde : la clé reste sur le téléphone
export const found = { at: 0, sig: '', items: [], details: {}, ...read(FOUND) };

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export const savePrefs = () => localStorage.setItem(PREFS, JSON.stringify(prefs));
export const saveFound = () => { try { localStorage.setItem(FOUND, JSON.stringify(found)); } catch { /* simple cache */ } };
export function replaceState(next) { Object.assign(state, next); return save(); }

// Demande au navigateur de ne pas effacer les données quand la place manque.
export const persist = () => navigator.storage?.persist?.().catch(() => false);
