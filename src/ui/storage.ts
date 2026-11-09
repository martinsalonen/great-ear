/**
 * The interval quiz's save (src/core/saved.ts), kept in the browser's
 * localStorage: on this device and in this browser only, never sent
 * anywhere. Storage can be switched off or full (private browsing, for
 * example); then the app simply doesn't remember, and never fails because
 * of it.
 */
const KEY = "ear-trainer:intervals";

/** What was saved, as stored, or undefined if nothing usable was. */
export function loadSaved(): unknown {
  try {
    const text = window.localStorage.getItem(KEY);
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

/** Saves the data, or does nothing if the browser won't store it. */
export function save(data: unknown): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Not remembering is better than failing.
  }
}
