import { describe, expect, it } from "vitest";
import { ALL_INTERVALS } from "../core/intervals";
import {
  askedDegree,
  chordShortcutFor,
  degreeKey,
  degreeShortcutFor,
  keyLabel,
  melodyShortcutFor,
  progressionShortcutFor,
  shortcutFor,
  type KeyPress,
} from "./shortcuts";

function press(code: string, extra: Partial<KeyPress> = {}): KeyPress {
  return {
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...extra,
  };
}

const interval = (code: string) => {
  const shortcut = shortcutFor(press(code));
  return shortcut?.kind === "interval" ? shortcut.interval : null;
};

describe("shortcutFor", () => {
  it("gives the major and perfect intervals on the number row", () => {
    expect(
      [
        "Digit2",
        "Digit3",
        "Digit4",
        "Digit5",
        "Digit6",
        "Digit7",
        "Digit8",
        "Digit9",
      ].map(interval),
    ).toEqual(["2M", "3M", "4P", "5P", "6M", "7M", "8P", "9M"]);
  });

  it("flattens them with the letter under the number", () => {
    expect(
      ["KeyW", "KeyE", "KeyT", "KeyY", "KeyU", "KeyO"].map(interval),
    ).toEqual([
      "2m",
      "3m",
      "4A", // the tritone, a flattened 5th
      "6m",
      "7m",
      "9m",
    ]);
  });

  it("gives the same intervals on the number pad", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
      expect(interval(`Numpad${n}`)).toBe(interval(`Digit${n}`));
    }
  });

  it("has a key for every interval, and no two share one", () => {
    const labels = ALL_INTERVALS.map(({ name }) => keyLabel(name));
    expect(new Set(labels).size).toBe(ALL_INTERVALS.length);
    expect(labels).toEqual([
      "W",
      "2",
      "E",
      "3",
      "4",
      "T",
      "5",
      "Y",
      "6",
      "U",
      "7",
      "8",
      "O",
      "9",
    ]);
  });

  it("plays with A, goes on with Space or Enter, compares with C", () => {
    expect(shortcutFor(press("KeyA"))).toEqual({ kind: "play" });
    expect(shortcutFor(press("KeyS"))).toEqual({ kind: "split" });
    expect(shortcutFor(press("Space"))).toEqual({ kind: "next" });
    expect(shortcutFor(press("Enter"))).toEqual({ kind: "next" });
    expect(shortcutFor(press("NumpadEnter"))).toEqual({ kind: "next" });
    expect(shortcutFor(press("KeyC"))).toEqual({ kind: "compare" });
  });

  it("ignores keys without a shortcut", () => {
    for (const code of ["KeyQ", "KeyR", "KeyI", "Digit1", "Digit0", "Tab"]) {
      expect(shortcutFor(press(code))).toBeNull();
    }
  });

  it("leaves keys with Ctrl, Cmd or Alt to the browser", () => {
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
      expect(shortcutFor(press("Digit3", { [modifier]: true }))).toBeNull();
      expect(shortcutFor(press("Space", { [modifier]: true }))).toBeNull();
    }
  });

  it("doesn't repeat while a key is held down", () => {
    expect(shortcutFor(press("Space", { repeat: true }))).toBeNull();
    expect(shortcutFor(press("Digit3", { repeat: true }))).toBeNull();
  });
});

describe("degreeShortcutFor", () => {
  it("gives degrees 1 to 7 on the number row and the number pad", () => {
    for (const degree of [1, 2, 3, 4, 5, 6, 7]) {
      expect(degreeShortcutFor(press(`Digit${degree}`))).toEqual({
        kind: "degree",
        degree,
      });
      expect(degreeShortcutFor(press(`Numpad${degree}`))).toEqual({
        kind: "degree",
        degree,
      });
    }
    expect(degreeShortcutFor(press("Digit8"))).toBeNull();
    expect(degreeShortcutFor(press("Digit0"))).toBeNull();
  });

  it("plays with A, the note with N, compares with C, goes on with Space", () => {
    expect(degreeShortcutFor(press("KeyA"))).toEqual({ kind: "play" });
    expect(degreeShortcutFor(press("KeyK"))).toBeNull();
    expect(degreeShortcutFor(press("KeyP"))).toBeNull();
    expect(degreeShortcutFor(press("KeyN"))).toEqual({ kind: "note" });
    expect(degreeShortcutFor(press("KeyC"))).toEqual({ kind: "compare" });
    expect(degreeShortcutFor(press("Space"))).toEqual({ kind: "next" });
    expect(degreeShortcutFor(press("Enter"))).toEqual({ kind: "next" });
    expect(degreeShortcutFor(press("KeyR"))).toBeNull();
  });

  it("leaves modified and repeating keys alone", () => {
    expect(degreeShortcutFor(press("Digit1", { metaKey: true }))).toBeNull();
    expect(degreeShortcutFor(press("Digit1", { repeat: true }))).toBeNull();
  });
});

describe("degree letters (#155)", () => {
  it("gives the lowered degrees on the letters below the numbers", () => {
    const letters = {
      KeyW: "b2",
      KeyE: "b3",
      KeyT: "b5",
      KeyY: "b6",
      KeyU: "b7",
    };
    for (const [code, degree] of Object.entries(letters)) {
      expect(degreeShortcutFor(press(code))).toEqual({
        kind: "degree",
        degree,
      });
    }
  });

  it("shows each degree's key on its answer", () => {
    expect(degreeKey(3)).toBe("3");
    expect(degreeKey("b3")).toBe("E");
    expect(degreeKey("b5")).toBe("T");
    expect(degreeKey("#4")).toBe("T");
    expect(degreeKey("b7")).toBe("U");
  });

  it("answers ♯4 with T where the group names it so", () => {
    expect(askedDegree("b5", [1, "#4", 5])).toBe("#4");
    expect(askedDegree("b5", [1, "b5", 5])).toBe("b5");
    expect(askedDegree("b3", [1, 3, 5])).toBeNull();
    expect(askedDegree(3, [1, 3, 5])).toBe(3);
  });
});

describe("chordShortcutFor (#161)", () => {
  it("answers with 1 to 5, plays with A, compares with C", () => {
    expect(chordShortcutFor(press("Digit1"))).toEqual({
      kind: "answer",
      index: 0,
    });
    expect(chordShortcutFor(press("Numpad5"))).toEqual({
      kind: "answer",
      index: 4,
    });
    expect(chordShortcutFor(press("Digit6"))).toBeNull();
    expect(chordShortcutFor(press("KeyA"))).toEqual({ kind: "play" });
    expect(chordShortcutFor(press("KeyC"))).toEqual({ kind: "compare" });
    expect(chordShortcutFor(press("Space"))).toEqual({ kind: "next" });
    expect(chordShortcutFor(press("Digit1", { metaKey: true }))).toBeNull();
  });
});

describe("melodyShortcutFor (#82)", () => {
  it("uses the degree number on both keyboards, including upper do", () => {
    for (const degree of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const row of ["Digit", "Numpad"]) {
        expect(melodyShortcutFor(press(row + degree))).toEqual({
          kind: "degree",
          degree,
        });
      }
    }
    expect(melodyShortcutFor(press("Digit9"))).toBeNull();
    expect(melodyShortcutFor(press("Digit8", { metaKey: true }))).toBeNull();
    expect(melodyShortcutFor(press("KeyA", { repeat: true }))).toBeNull();
  });

  it("uses the same controls as Chord progressions", () => {
    for (const code of ["KeyA", "KeyC", "Enter", "Space", "Backspace"]) {
      expect(melodyShortcutFor(press(code))).toEqual(
        progressionShortcutFor(press(code)),
      );
    }
  });
});

describe("progressionShortcutFor (#164)", () => {
  it("enters with 1 to 7, takes back with Backspace, plays with A", () => {
    expect(progressionShortcutFor(press("Digit1"))).toEqual({
      kind: "answer",
      index: 0,
    });
    expect(progressionShortcutFor(press("Numpad7"))).toEqual({
      kind: "answer",
      index: 6,
    });
    expect(progressionShortcutFor(press("Digit8"))).toBeNull();
    expect(progressionShortcutFor(press("Backspace"))).toEqual({
      kind: "back",
    });
    expect(progressionShortcutFor(press("KeyA"))).toEqual({ kind: "play" });
    expect(progressionShortcutFor(press("KeyC"))).toEqual({ kind: "compare" });
    expect(progressionShortcutFor(press("Enter"))).toEqual({ kind: "next" });
    expect(
      progressionShortcutFor(press("Backspace", { repeat: true })),
    ).toBeNull();
    expect(
      progressionShortcutFor(press("Digit1", { ctrlKey: true })),
    ).toBeNull();
  });
});
