import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { moveOldKeys, save } from "./storage";

const KEY = "great-ear:intervals";
const getItem = vi.fn<(key: string) => string | null>();
const setItem = vi.fn<(key: string, value: string) => void>();

beforeEach(() => {
  vi.stubGlobal("window", { localStorage: { getItem, setItem } });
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

/** A working localStorage, kept in a Map. */
function fakeStorage(entries: Record<string, string>) {
  const items = new Map(Object.entries(entries));
  return {
    items,
    get length() {
      return items.size;
    },
    key: (i: number) => [...items.keys()][i] ?? null,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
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

it("doesn't fail when storage is switched off", () => {
  vi.stubGlobal("window", {
    get localStorage() {
      throw new Error("denied");
    },
  });
  expect(() => moveOldKeys()).not.toThrow();
});
