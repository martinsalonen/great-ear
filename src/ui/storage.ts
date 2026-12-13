import { isNewerSave } from "../core/saved";

/**
 * The interval quiz's save (src/core/saved.ts), kept in the browser's
 * localStorage: on this device and in this browser only, never sent
 * anywhere. Storage can be switched off or full (private browsing, for
 * example); then the app simply doesn't remember, and never fails because
 * of it.
 */
const KEY = "ear-trainer:intervals";

/** The scale-degree exercise's save (src/core/degreeQuiz.ts), kept apart. */
export const DEGREES_KEY = "ear-trainer:degrees";

/** The chords exercise's save (src/core/chordQuiz.ts), kept apart. */
export const CHORDS_KEY = "ear-trainer:chords";

/** The chord-progressions exercise's save (src/core/progressionQuiz.ts). */
export const PROGRESSIONS_KEY = "ear-trainer:progressions";

/** A stored text's data, or undefined if it's missing or damaged. */
function parsed(text: string | null): unknown {
  try {
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

/** What was saved, as stored, or undefined if nothing usable was. */
export function loadSaved(key = KEY): unknown {
  try {
    return parsed(window.localStorage.getItem(key));
  } catch {
    return undefined;
  }
}

/**
 * Whether anything is stored under the save's key, usable or not: false
 * only on a first visit (or with storage switched off).
 */
export function hasSaved(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Saves the data, or does nothing if the browser won't store it. Never over
 * a save from a newer version of the app, as after a rollback: that version
 * can still read it. Until it's back, nothing is remembered. If what's stored
 * can't be read at all, it could be such a save, so that's left alone too.
 */
export function save(data: { version: number }, key = KEY): void {
  try {
    const stored = parsed(window.localStorage.getItem(key));
    if (isNewerSave(stored, data.version)) return;
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Not remembering is better than failing.
  }
}

/** A small preference, such as a switch's position, under its own key. */
export function loadPreference(name: string): unknown {
  try {
    const text = window.localStorage.getItem(`ear-trainer:${name}`);
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

export function savePreference(name: string, value: unknown): void {
  try {
    window.localStorage.setItem(`ear-trainer:${name}`, JSON.stringify(value));
  } catch {
    // As with the save: not remembering is better than failing.
  }
}
