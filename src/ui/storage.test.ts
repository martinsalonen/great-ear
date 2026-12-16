import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  loadPreference,
  loadSaved,
  moveOldKeys,
  save,
  savePreference,
} from "./storage";

const KEY = "great-ear:intervals";
const getItem = vi.fn<(key: string) => string | null>();
const setItem = vi.fn<(key: string, value: string) => void>();
const removeItem = vi.fn<(key: string) => void>();

beforeEach(() => {
  vi.stubGlobal("window", { localStorage: { getItem, setItem, removeItem } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("saves over a missing, damaged or older save", () => {
  for (const stored of [null, "{ not json", "42", '{"version":1}']) {
    getItem.mockReturnValue(stored);
    setItem.mockClear();
    save({ version: 2 });
    expect(setItem).toHaveBeenCalledExactlyOnceWith(KEY, '{"version":2}');
  }
});

it("leaves a newer version's save alone", () => {
  getItem.mockReturnValue('{"version":3}');
  save({ version: 2 });
  expect(setItem).not.toHaveBeenCalled();
});

it("doesn't save when it can't tell what's stored", () => {
  getItem.mockImplementation(() => {
    throw new Error("can't read");
  });
  save({ version: 2 });
  expect(setItem).not.toHaveBeenCalled();
});

/**
 * A working localStorage, kept in a Map. Like a browser's, it refuses a
 * write that would take it past `limit` characters, keys and values together.
 */
function fakeStorage(entries: Record<string, string>, limit = Infinity) {
  const items = new Map(Object.entries(entries));
  const size = () =>
    [...items].reduce(
      (sum, [key, value]) => sum + key.length + value.length,
      0,
    );
  return {
    items,
    get length() {
      return items.size;
    },
    key: (i: number) => [...items.keys()][i] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      const before = items.get(key);
      const grows =
        key.length +
        value.length -
        (before === undefined ? 0 : key.length + before.length);
      if (size() + grows > limit) throw new Error("QuotaExceededError");
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  };
}

it("moves what's stored under the old name to the new one", () => {
  const storage = fakeStorage({
    "ear-trainer:intervals": '{"version":1}',
    "ear-trainer:settings-open": "true",
    "someone-else": "x",
  });
  vi.stubGlobal("window", { localStorage: storage });
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:intervals": '{"version":1}',
    "great-ear:settings-open": "true",
    "someone-else": "x",
  });
});

it("keeps what's already stored under the new name", () => {
  const storage = fakeStorage({
    "ear-trainer:degrees": '{"version":1,"old":true}',
    "great-ear:degrees": '{"version":1}',
  });
  vi.stubGlobal("window", { localStorage: storage });
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:degrees": '{"version":1}',
  });
});

it("leaves storage alone when nothing is under the old name", () => {
  const storage = fakeStorage({ "great-ear:chords": '{"version":1}' });
  vi.stubGlobal("window", { localStorage: storage });
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:chords": '{"version":1}',
  });
});

it("keeps the old key when the copy can't be stored", () => {
  const storage = fakeStorage({ "ear-trainer:intervals": '{"version":1}' });
  storage.setItem = () => {
    throw new Error("full");
  };
  vi.stubGlobal("window", { localStorage: storage });
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "ear-trainer:intervals": '{"version":1}',
  });
});

it("still moves the other keys when one doesn't fit", () => {
  const big = JSON.stringify({ version: 1, stats: "x".repeat(200) });
  const entries = {
    "ear-trainer:chords": '{"version":1}',
    "ear-trainer:intervals": big,
    "ear-trainer:settings-open": "true",
  };
  // Room for copies of the small ones, not of the big one.
  const room = 100;
  const used = Object.entries(entries).reduce(
    (sum, [key, value]) => sum + key.length + value.length,
    0,
  );
  const storage = fakeStorage(entries, used + room);
  vi.stubGlobal("window", { localStorage: storage });
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:chords": '{"version":1}',
    "ear-trainer:intervals": big,
    "great-ear:settings-open": "true",
  });
});

it("finds what didn't move, and keeps it through saving and the next start", () => {
  const progress = { version: 1, stats: "x".repeat(200) };
  const big = JSON.stringify(progress);
  const storage = fakeStorage({ "ear-trainer:intervals": big }, 300);
  vi.stubGlobal("window", { localStorage: storage });

  // Too full to hold a second copy, so it stays under the old name...
  moveOldKeys();
  expect(Object.fromEntries(storage.items)).toEqual({
    "ear-trainer:intervals": big,
  });
  // ...where the app still finds it, rather than starting afresh.
  expect(loadSaved()).toEqual(progress);

  // Saving what it found, as the app does at once, doesn't fit next to it
  // either, and loses nothing.
  save({ ...progress, version: 1 });
  expect(Object.fromEntries(storage.items)).toEqual({
    "ear-trainer:intervals": big,
  });

  // A smaller save does fit: then it replaces the old name, never beside it.
  save({ version: 1 });
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:intervals": '{"version":1}',
  });

  // The next start finds nothing left to move, and keeps that save.
  moveOldKeys();
  expect(loadSaved()).toEqual({ version: 1 });
});

it("doesn't write over a newer version's save that hasn't moved", () => {
  const newer = '{"version":3}';
  const storage = fakeStorage({ "ear-trainer:intervals": newer });
  vi.stubGlobal("window", { localStorage: storage });
  save({ version: 2 });
  expect(Object.fromEntries(storage.items)).toEqual({
    "ear-trainer:intervals": newer,
  });
});

it("finds a preference that hasn't moved, and moves it when it's saved", () => {
  const storage = fakeStorage({ "ear-trainer:settings-open": "true" });
  vi.stubGlobal("window", { localStorage: storage });
  expect(loadPreference("settings-open")).toBe(true);
  savePreference("settings-open", false);
  expect(Object.fromEntries(storage.items)).toEqual({
    "great-ear:settings-open": "false",
  });
});

it("doesn't fail when storage is switched off", () => {
  vi.stubGlobal("window", {
    get localStorage() {
      throw new Error("denied");
    },
  });
  expect(() => moveOldKeys()).not.toThrow();
});
