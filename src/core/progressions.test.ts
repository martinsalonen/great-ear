import { Chord as TonalChord, Key } from "tonal";
import { describe, expect, it } from "vitest";
import { TONICS } from "./intervals";
import {
  PROGRESSION_LEVELS,
  STEP_CHORDS,
  chordsAt,
} from "./progressionProgress";
import {
  HOME,
  LENGTHS,
  MAJOR_NUMERALS,
  MINOR_NUMERALS,
  MODES,
  MODE_NUMERALS,
  MOVES,
  askable,
  canFollow,
  canMake,
  chordName,
  chordsByPlace,
  keyChord,
  keyLabel,
  numeralLabel,
  numeralName,
  progressionChords,
  progressionCount,
  progressionQuestion,
  spelledTonic,
  triadNotes,
  type Mode,
  type ProgressionLevel,
  type Numeral,
} from "./progressions";

function seeded(seed = 164): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

/** Whether a whole progression keeps the rules. */
function keepsRules(
  mode: ProgressionLevel,
  chords: readonly Numeral[],
): boolean {
  return chords.every((n, i) => canFollow(mode, chords.slice(0, i), n));
}

/** Every progression of a length from the chords, by brute force. */
function all(
  mode: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): Numeral[][] {
  const out: Numeral[][] = [];
  const go = (so: Numeral[]) => {
    if (so.length === length) {
      out.push(so);
      return;
    }
    for (const next of chosen) {
      if (canFollow(mode, so, next)) go([...so, next]);
    }
  };
  go([]);
  return out;
}

/**
 * The share of answers that could be worked out from the chords around
 * them, by someone sure of every other chord: answers with only one chord
 * that fits there.
 */
function deducible(
  mode: ProgressionLevel,
  chosen: readonly Numeral[],
  length: number,
): number {
  let certain = 0;
  let slots = 0;
  for (const chords of all(mode, chosen, length)) {
    for (let slot = 1; slot < length; slot++) {
      slots++;
      const fits = chosen.filter((n) =>
        keepsRules(mode, [
          ...chords.slice(0, slot),
          n,
          ...chords.slice(slot + 1),
        ]),
      );
      if (fits.length < 2) certain++;
    }
  }
  return certain / slots;
}

/** For tests that go through every choice and length: CI's runners are
 * shared and can be ten times slower than a laptop, past the 5 s default
 * (#184). */
const EXHAUSTIVE_TIMEOUT = 20_000;

/** Every choice of chords in a mode: the home chord and any others. */
function everyChoice(mode: Mode): Numeral[][] {
  const others = MODE_NUMERALS[mode].filter((n) => n !== HOME[mode]);
  const choices: Numeral[][] = [];
  for (let mask = 1; mask < 2 ** others.length; mask++) {
    choices.push([HOME[mode], ...others.filter((_, i) => (mask >> i) & 1)]);
  }
  return choices;
}

describe("the chords of a key", () => {
  it("names each numeral as the page shows it", () => {
    expect(MAJOR_NUMERALS.map(numeralLabel)).toEqual([
      "I",
      "ii",
      "iii",
      "IV",
      "V",
      "vi",
      "vii°",
    ]);
    expect(MINOR_NUMERALS.map(numeralLabel)).toEqual([
      "i",
      "♭III",
      "iv",
      "v",
      "V",
      "♭VI",
      "♭VII",
    ]);
  });

  it("gives v and V different spoken names (#167's review)", () => {
    expect(numeralName("v")).toBe("v, minor five");
    expect(numeralName("V")).toBe("V, major five");
    expect(numeralName("VI")).toBe("♭VI, major flat six");
    expect(numeralName("ii")).toBe("ii, minor two");
    const spoken = MODES.flatMap((m) => MODE_NUMERALS[m].map(numeralName));
    // V is in both keys, the same chord.
    expect(new Set(spoken).size).toBe(spoken.length - 1);
  });

  it("spells each major chord for its key", () => {
    expect(MAJOR_NUMERALS.map((n) => chordName("major", "C", n))).toEqual([
      "C",
      "Dm",
      "Em",
      "F",
      "G",
      "Am",
      "B°",
    ]);
    // #164's review: vii° in F♯ major is E♯ G♯ B, not F G♯ B.
    expect(triadNotes("major", "F#", "vii")).toEqual(["E#", "G#", "B"]);
    expect(chordName("major", "F#", "vii")).toBe("E♯°");
    expect(chordName("major", "Eb", "ii")).toBe("Fm");
    expect(keyLabel("major", "Db")).toBe("D♭ major");
  });

  it("spells each minor chord for its key, minor keys as minor keys", () => {
    expect(MINOR_NUMERALS.map((n) => chordName("minor", "A", n))).toEqual([
      "Am",
      "C",
      "Dm",
      "Em",
      "E",
      "F",
      "G",
    ]);
    // D♭ is spelled C♯ as a minor key, as the scale-degree page does.
    expect(spelledTonic("minor", "Db")).toBe("C#");
    expect(keyLabel("minor", "Db")).toBe("C♯ minor");
    // #167's review: v, V and ♭VII in C♯ minor.
    expect(triadNotes("minor", "Db", "v")).toEqual(["G#", "B", "D#"]);
    expect(triadNotes("minor", "Db", "V")).toEqual(["G#", "B#", "D#"]);
    expect(triadNotes("minor", "Db", "VII")).toEqual(["B", "D#", "F#"]);
    expect(chordName("minor", "Db", "V")).toBe("G♯");
  });

  it("agrees with Tonal's keys in every key (review of #168)", () => {
    // The numerals' table is the app's own (labels, course order); each
    // chord's notes must be what Tonal's key data gives. Minor: natural
    // minor's triads, and V from harmonic minor.
    const notes = (name: string) => TonalChord.get(name).notes;
    const minorPlaces: Partial<Record<Numeral, number>> = {
      i: 0,
      III: 2,
      iv: 3,
      v: 4,
      VI: 5,
      VII: 6,
    };
    for (const tonic of TONICS) {
      const major = Key.majorKey(tonic).triads;
      MAJOR_NUMERALS.forEach((numeral, index) => {
        expect(
          triadNotes("major", tonic, numeral),
          `${numeral} in ${tonic}`,
        ).toEqual(notes(major[index] ?? ""));
      });
      const minor = Key.minorKey(spelledTonic("minor", tonic));
      for (const numeral of MINOR_NUMERALS) {
        const place = minorPlaces[numeral];
        const name =
          place === undefined
            ? minor.harmonic.triads[4]
            : minor.natural.triads[place];
        expect(
          triadNotes("minor", tonic, numeral),
          `${numeral} in ${tonic} minor`,
        ).toEqual(notes(name ?? ""));
      }
    }
  });

  it("voices each chord with its own notes, vii° with its 3rd doubled", () => {
    expect(keyChord("I").upper).toEqual(["1P", "3M", "5P"]);
    expect(keyChord("vi").upper).toEqual(["6M", "1P", "3M"]);
    // B–D–F–D in C: the leading note isn't doubled.
    expect(keyChord("vii")).toEqual({ root: "7M", upper: ["2M", "4P", "2M"] });
    expect(keyChord("VI").upper).toEqual(["6m", "1P", "3m"]);
    expect(keyChord("v").upper).toEqual(["5P", "7m", "2M"]);
    expect(keyChord("V").upper).toEqual(["5P", "7M", "2M"]);
  });
});

describe("which chord can follow which", () => {
  it("starts on the home chord", () => {
    expect(canFollow("major", [], "I")).toBe(true);
    expect(canFollow("major", [], "V")).toBe(false);
    expect(canFollow("minor", [], "i")).toBe(true);
    expect(canFollow("minor", [], "I")).toBe(false);
  });

  it("follows the moves, or strikes a chord again, never three times", () => {
    expect(canFollow("major", ["I", "V"], "vi")).toBe(true);
    expect(canFollow("major", ["I", "V"], "ii")).toBe(false);
    expect(canFollow("major", ["I", "V"], "V")).toBe(true);
    expect(canFollow("major", ["I", "V", "V"], "V")).toBe(false);
    expect(canFollow("minor", ["i", "VI"], "VII")).toBe(true);
    expect(canFollow("minor", ["i", "V"], "VII")).toBe(false);
  });

  it("allows the common minor progressions", () => {
    const common: Numeral[][] = [
      ["i", "VI", "VII", "i"],
      ["i", "VI", "III", "VII"],
      ["i", "III", "VI", "V"],
      ["i", "VII", "VI", "V"],
      ["i", "iv", "v", "i"],
      ["i", "iv", "V", "i"],
    ];
    for (const chords of common) {
      expect(keepsRules("minor", chords), chords.join(" ")).toBe(true);
    }
  });

  it("lets every chord that can go to V go to v too (#167's review)", () => {
    for (const from of MINOR_NUMERALS) {
      const moves = MOVES.minor[from] ?? [];
      if (moves.includes("V")) expect(moves, from).toContain("v");
    }
  });

  it("gives every chord at least two others to go to", () => {
    for (const mode of MODES) {
      for (const numeral of MODE_NUMERALS[mode]) {
        expect(MOVES[mode][numeral]?.length ?? 0).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("gives every chord two others to go to within every course step", () => {
    for (const mode of PROGRESSION_LEVELS) {
      for (let step = 1; step <= STEP_CHORDS[mode].length; step++) {
        const chosen = chordsAt(mode, step);
        for (const numeral of chosen) {
          // Struck again, or one of at least two others.
          const next = chosen.filter((n) => canFollow(mode, [numeral], n));
          expect(
            next.length,
            `${numeral} in ${mode} step ${step}`,
          ).toBeGreaterThan(2);
        }
      }
    }
  });

  it("leaves no answer certain in a level's step 1 at 3 or 4 chords", () => {
    for (const mode of PROGRESSION_LEVELS) {
      expect(deducible(mode, chordsAt(mode, 1), 3)).toBe(0);
      expect(deducible(mode, chordsAt(mode, 1), 4)).toBe(0);
    }
  });

  it("leaves few answers certain from their neighbours in any step", () => {
    // #164's review: without repeats, every answer in step 1 at 4 chords
    // could be worked out. With them, at most about 3.5% in any major
    // step, under 1% in minor.
    for (const mode of PROGRESSION_LEVELS) {
      const limit = mode === "major" ? 0.04 : 0.01;
      for (let step = 1; step <= STEP_CHORDS[mode].length; step++) {
        for (const length of [3, 4, 5]) {
          expect(deducible(mode, chordsAt(mode, step), length)).toBeLessThan(
            limit,
          );
        }
      }
    }
  });
});

describe("what can be asked", () => {
  it("counts the progressions", () => {
    // I I IV, I I V; I IV then IV, V or I; I V then V, I or IV.
    expect(progressionCount("major", ["I", "IV", "V"], 3)).toBe(2 + 3 + 3);
    expect(progressionCount("major", ["IV", "V"], 3)).toBe(0);
  });

  it("drops progressions that pass a chord forced by the ones before", () => {
    // #167's review: with I and V only, I–I must go on to V. Without
    // I–I, every progression starts I–V, so V is forced there too, and
    // nothing is left to ask.
    // I–I–V, I–V–V and I–V–I.
    expect(progressionCount("major", ["I", "V"], 3)).toBe(3);
    expect(askable("major", ["I", "V"], 3)).toEqual([]);
    expect(canMake("major", ["I", "V"], 3)).toBe(false);
    // i, ♭III and ♭VI: i–♭III–♭III can only go on to ♭VI.
    expect(
      askable("minor", ["i", "III", "VI"], 4).some(
        (c) => c[1] === "III" && c[2] === "III",
      ),
    ).toBe(false);
  });

  it("keeps every progression of every course step", () => {
    for (const mode of PROGRESSION_LEVELS) {
      for (let step = 1; step <= STEP_CHORDS[mode].length; step++) {
        for (const length of [3, 4, 5]) {
          const chosen = chordsAt(mode, step);
          expect(askable(mode, chosen, length)).toHaveLength(
            progressionCount(mode, chosen, length),
          );
          expect(canMake(mode, chosen, length)).toBe(true);
        }
      }
    }
  });

  it("finds the chords each place can have", () => {
    expect(
      chordsByPlace("major", ["I", "IV", "V"], 3).map((p) => [...p].sort()),
    ).toEqual([["I"], ["I", "IV", "V"], ["I", "IV", "V"]]);
  });

  it("can't make a question where an answer is known before it's heard", () => {
    // Review of #165: I and vi alone make only I–I–vi and I–vi–vi
    // at 3 chords, so the last is always vi.
    expect(canMake("major", ["I", "vi"], 3)).toBe(false);
    expect(canMake("major", ["I", "iii"], 3)).toBe(false);
    expect(canMake("major", ["I", "iii", "vi"], 5)).toBe(false);
    // No two chords can make a question at all: one of the two is forced.
    for (const mode of MODES) {
      for (const chosen of everyChoice(mode).filter((c) => c.length === 2)) {
        for (const length of LENGTHS) {
          expect(canMake(mode, chosen, length), chosen.join(" ")).toBe(false);
        }
      }
    }
  });

  it("still makes questions from the choices that can", () => {
    // #168's review: the counts below say how many are greyed out; these
    // say some that mustn't be.
    const fine: [Mode, Numeral[], number[]][] = [
      ["major", ["I", "IV", "V"], [3, 4, 5, 6]],
      ["major", ["I", "V", "vi"], [3, 4]],
      ["major", ["I", "ii", "IV", "V", "vi"], [3, 4, 5, 6]],
      ["minor", ["i", "VI", "VII"], [3, 4, 5, 6]],
      ["minor", ["i", "III", "VI", "VII"], [3, 4, 5, 6]],
    ];
    for (const [mode, chosen, lengths] of fine) {
      for (const length of lengths) {
        expect(
          canMake(mode, chosen, length),
          `${chosen.join(" ")}:${length}`,
        ).toBe(true);
      }
    }
    // Possible before #168, greyed out by the stricter rule on purpose:
    // I iii vi at 4 and I V at any length, where some chord would be forced.
    expect(canMake("major", ["I", "iii", "vi"], 4)).toBe(false);
    expect(canMake("major", ["I", "V"], 6)).toBe(false);
  });

  // Every choice at every length: collected and checked once, as one
  // expect() per place is slow, with a longer limit for a busy CI runner
  // (#184).
  it(
    "asks only progressions with every answer in doubt, in every choice",
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      const certain: string[] = [];
      for (const mode of MODES) {
        let greyed = 0;
        for (const chosen of everyChoice(mode)) {
          for (const length of LENGTHS) {
            if (!canMake(mode, chosen, length)) {
              greyed++;
              continue;
            }
            const kept = askable(mode, chosen, length);
            for (let place = 1; place < length; place++) {
              const where = `${mode} ${chosen.join(" ")}:${length}, place ${place}`;
              // Across questions, at least two chords in every place…
              if (new Set(kept.map((c) => c[place])).size <= 1) {
                certain.push(`${where}: one chord in every question`);
              }
              // …and after any beginning, at least two ways on.
              const starts = new Map<string, Set<Numeral>>();
              for (const chords of kept) {
                const start = chords.slice(0, place).join(" ");
                const set = starts.get(start) ?? new Set<Numeral>();
                set.add(chords[place] ?? HOME[mode]);
                starts.set(start, set);
              }
              for (const [start, nexts] of starts) {
                if (nexts.size <= 1) {
                  certain.push(
                    `${where}: only ${[...nexts].join()} after ${start}`,
                  );
                }
              }
            }
          }
        }
        // Greyed out in free practice, of 64 choices at 4 lengths each.
        expect(greyed).toBe(mode === "major" ? 84 : 66);
      }
      expect(certain).toEqual([]);
    },
  );
});

describe("generating a progression", () => {
  it("keeps the rules, the chords chosen and the length", () => {
    const random = seeded();
    for (const mode of MODES) {
      for (let i = 0; i < 300; i++) {
        const length = LENGTHS[i % LENGTHS.length] ?? 4;
        const chosen = chordsAt(mode, (i % STEP_CHORDS[mode].length) + 1);
        const chords = progressionChords(mode, chosen, length, random);
        expect(chords).toHaveLength(length);
        expect(chords[0]).toBe(HOME[mode]);
        expect(keepsRules(mode, chords)).toBe(true);
        expect(chords.every((n) => chosen.includes(n))).toBe(true);
      }
    }
  });

  it("only asks progressions that can be asked", () => {
    // A choice where some progressions are dropped, but questions remain.
    const chosen = everyChoice("major").find(
      (c) =>
        canMake("major", c, 4) &&
        askable("major", c, 4).length < progressionCount("major", c, 4),
    );
    expect(chosen).toBeDefined();
    const random = seeded(5);
    const kept = askable("major", chosen ?? [], 4).map((c) => c.join(" "));
    for (let i = 0; i < 200; i++) {
      const chords = progressionChords("major", chosen ?? [], 4, random);
      expect(kept).toContain(chords.join(" "));
    }
  });

  it("ends on any chord, not only the home chord or V", () => {
    const random = seeded(3);
    for (const mode of MODES) {
      const endings = new Set<Numeral>();
      for (let i = 0; i < 400; i++) {
        const chords = progressionChords(mode, chordsAt(mode, 5), 4, random);
        endings.add(chords[chords.length - 1] ?? HOME[mode]);
      }
      expect([...endings].sort()).toEqual([...MODE_NUMERALS[mode]].sort());
    }
  });

  it("asks a chord more often when it weighs more", () => {
    const random = seeded(11);
    let plain = 0;
    let weighted = 0;
    for (let i = 0; i < 400; i++) {
      plain += progressionChords("major", chordsAt("major", 3), 4, random)
        .slice(1)
        .filter((n) => n === "vi").length;
      weighted += progressionChords(
        "major",
        chordsAt("major", 3),
        4,
        random,
        (n) => (n === "vi" ? 4 : 1),
      )
        .slice(1)
        .filter((n) => n === "vi").length;
    }
    expect(weighted).toBeGreaterThan(plain * 1.5);
  });

  it("refuses chords that can't make the length", () => {
    expect(() => progressionChords("major", ["I", "vi"], 4)).toThrow(
      RangeError,
    );
  });

  it("makes a question in a key with a voicing", () => {
    const question = progressionQuestion(
      "minor",
      "D",
      chordsAt("minor", 1),
      3,
      seeded(),
    );
    expect(question.mode).toBe("minor");
    expect(question.tonic).toBe("D");
    expect(question.chords).toHaveLength(3);
    expect(question.chords[0]).toBe("i");
    expect([0, 1, 2]).toContain(question.voicing);
    expect(TONICS).toContain(question.tonic);
  });
});

describe("borrowed chords in major", () => {
  it("can finish on any choice or stay diatonic, with no forced continuation", () => {
    for (const step of [1, 2, 3]) {
      const chosen = chordsAt("borrowed", step);
      for (const length of step === 3 ? [3, 4, 5] : [3, 4]) {
        const questions = askable("borrowed", chosen, length);
        const next = new Map<string, Set<Numeral>>();
        for (const chords of questions) {
          expect(chords[0]).toBe("I");
          chords.forEach((n, i) => {
            if (i === 0) return;
            const prefix = chords.slice(0, i).join(" ");
            const possible = next.get(prefix) ?? new Set();
            possible.add(n);
            next.set(prefix, possible);
          });
        }
        expect(
          Math.min(...Array.from(next.values(), (set) => set.size)),
        ).toBeGreaterThan(1);
        expect(new Set(questions.map((q) => q.at(-1)))).toEqual(
          new Set(chosen),
        );
        expect(
          questions.some((q) =>
            q.every((n) => MAJOR_NUMERALS.some((m) => m === n)),
          ),
        ).toBe(true);
      }
    }
  });

  it("puts both sides of each contrast in matching musical contexts", () => {
    const questions = askable("borrowed", chordsAt("borrowed", 3), 4).map((q) =>
      q.join(" "),
    );
    for (const phrase of [
      "I V IV I",
      "I VII IV I",
      "I IV V I",
      "I iv V I",
      "I V vi IV",
      "I V VI IV",
      "I vi VII I",
      "I VI VII I",
      "I IV iv I",
    ])
      expect(questions).toContain(phrase);
    for (const [a, b] of [
      ["IV", "iv"],
      ["vi", "VI"],
    ] as const) {
      for (const n of chordsAt("borrowed", 3)) {
        if (n === a || n === b) continue;
        expect(canFollow("borrowed", [n], a)).toBe(
          canFollow("borrowed", [n], b),
        );
        expect(canFollow("borrowed", [a], n)).toBe(
          canFollow("borrowed", [b], n),
        );
      }
    }
  });
});
