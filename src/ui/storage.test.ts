import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { save } from "./storage";

const KEY = "ear-trainer:intervals";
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
