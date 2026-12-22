import { isNewerSave } from "../core/saved";

/** Every key the app stores starts with this. */
const PREFIX = "great-ear:";

/**
 * The prefix the app used under its first name. Until what's stored under it
 * has moved (moveOldKeys), reading falls back to it, and it's deleted only
 * once its replacement is stored. Remove it, and the fallbacks, once every
 * device has had time to open a version that moves it.
 */
const OLD_PREFIX = "ear-trainer:";

/** The old name of a key, under the app's first name. */
function oldKeyFor(key: string): string {
  return OLD_PREFIX + key.slice(PREFIX.length);
}

/**
 * What's stored under the key, or under its old name if nothing is yet:
 * a move that failed (storage full, say) leaves the data there.
 */
function read(key: string): string | null {
  return (
    window.localStorage.getItem(key) ??
    window.localStorage.getItem(oldKeyFor(key))
  );
}

/**
 * Stores the value, then deletes the key's old name. Only once the value is
 * stored: what was there is never lost to a write that failed. Throws if the
 * browser won't store it.
 */
function write(key: string, value: string): void {
  window.localStorage.setItem(key, value);
  window.localStorage.removeItem(oldKeyFor(key));
}

/**
 * The interval quiz's save (src/core/saved.ts), kept in the browser's
 * localStorage: on this device and in this browser only, never sent
 * anywhere. Storage can be switched off or full (private browsing, for
 * example); then the app simply doesn't remember, and never fails because
 * of it.
 */
const KEY = `${PREFIX}intervals`;

/** The scale-degree exercise's save (src/core/degreeQuiz.ts), kept apart. */
export const DEGREES_KEY = `${PREFIX}degrees`;

/** The chords exercise's save (src/core/chordQuiz.ts), kept apart. */
export const CHORDS_KEY = `${PREFIX}chords`;

/** The chord-progressions exercise's save (src/core/progressionQuiz.ts). */
export const PROGRESSIONS_KEY = `${PREFIX}progressions`;

export const MELODIES_KEY = `${PREFIX}melodies`;
export const MEMORY_KEY = `${PREFIX}musical-memory`;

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
    return parsed(read(key));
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
    return read(KEY) !== null;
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
    const stored = parsed(read(key));
    if (isNewerSave(stored, data.version)) return;
    write(key, JSON.stringify(data));
  } catch {
    // Not remembering is better than failing.
  }
}

/** A small preference, such as a switch's position, under its own key. */
export function loadPreference(name: string): unknown {
  try {
    const text = read(`${PREFIX}${name}`);
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

export function savePreference(name: string, value: unknown): void {
  try {
    write(`${PREFIX}${name}`, JSON.stringify(value));
  } catch {
    // As with the save: not remembering is better than failing.
  }
}

/**
 * Moves everything stored under the old prefix to the same name under the
 * new one. Run once at start-up. Something already stored under the new name
 * wins: it's only ever written from what was read, old name included, so
 * it's at least as recent. Each key moves on its own: if one doesn't fit,
 * the others still move, and it stays where it is, where reading still finds
 * it, to be tried again on the next visit.
 */
export function moveOldKeys(): void {
  let storage: Storage;
  const oldKeys: string[] = [];
  try {
    storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(OLD_PREFIX)) oldKeys.push(key);
    }
  } catch {
    return; // Storage is switched off: nothing to move.
  }
  for (const oldKey of oldKeys) {
    try {
      const newKey = PREFIX + oldKey.slice(OLD_PREFIX.length);
      if (storage.getItem(newKey) === null) {
        const value = storage.getItem(oldKey);
        if (value === null) continue;
        storage.setItem(newKey, value);
      }
      storage.removeItem(oldKey);
    } catch {
      // Left where it is, for next time.
    }
  }
}
