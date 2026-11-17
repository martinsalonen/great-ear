import { describe, expect, it } from "vitest";
import { Note, Scale } from "tonal";
import {
  DEGREES,
  DEGREE_SCALES,
  OWN_DEGREES,
  PLACES,
  SCALE_DEGREES,
  STARTING_DEGREES,
  STAT_DEGREES,
  degreeLabel,
  degreeNumber,
  degreeQuestion,
  displayNote,
  isMinorScale,
  keyName,
  keyRange,
  keyTonic,
  midiOf,
  nearestPlace,
  otherTonic,
  placeNote,
  QUESTION_HIGH,
  QUESTION_LOW,
  REGISTERS,
  questionPlace,
  resolution,
  semitones,
  statDegree,
  statLabel,
  switchDegrees,
  tonicNote,
  VOICINGS,
  type Degree,
  type DegreeScale,
} from "./degrees";
import { TONICS } from "./intervals";

/** For tests that go through every key and group: CI's runners are shared
 * and can be ten times slower than a laptop, past the 5 s default (#184). */
const EXHAUSTIVE_TIMEOUT = 20_000;

const fixed = (value: number) => () => value;

/** A random() that returns the given values in turn. */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => values[index++ % values.length] ?? 0;
}

describe("degreeLabel", () => {
  it("names each degree by number and movable-do syllable", () => {
    expect(DEGREES.map(degreeLabel)).toEqual([
      "1 do",
      "2 re",
      "3 mi",
      "4 fa",
      "5 so",
      "6 la",
      "7 ti",
    ]);
  });

  it("starts a first session with do, mi and so", () => {
    expect(STARTING_DEGREES).toEqual([1, 3, 5]);
  });
});

describe("tonicNote", () => {
  it("keeps the tonic between G3 and F#4", () => {
    const midis = TONICS.map((tonic) => midiOf(tonicNote(tonic)));
    expect(Math.min(...midis)).toBe(midiOf("G3"));
    expect(Math.max(...midis)).toBe(midiOf("F#4"));
    expect(tonicNote("C")).toBe("C4");
    expect(tonicNote("Bb")).toBe("Bb3");
  });
});

describe("placeNote", () => {
  it("spells each degree as the key's major scale does, in all 12 keys", () => {
    for (const tonic of TONICS) {
      const scale = Scale.get(`${tonic} major`).notes;
      const spelled = DEGREES.map((degree) =>
        Note.pitchClass(placeNote(tonic, { degree, octave: 0 })),
      );
      expect(spelled).toEqual(scale);
    }
  });

  it("spells F# major's 7th as E#, not F", () => {
    expect(placeNote("F#", { degree: 7, octave: 0 })).toBe("E#5");
  });

  it("moves notes below the tonic and to the do above", () => {
    expect(placeNote("C", { degree: 5, octave: -1 })).toBe("G3");
    expect(placeNote("C", { degree: 7, octave: -1 })).toBe("B3");
    expect(placeNote("C", { degree: 1, octave: 1 })).toBe("C5");
    expect(placeNote("G", { degree: 1, octave: 1 })).toBe("G4");
  });
});

describe("PLACES", () => {
  it("has every degree in the octave below the tonic and the one from it up", () => {
    const midis = PLACES.map((place) => midiOf(placeNote("C", place)));
    expect(PLACES[0]).toEqual({ degree: 1, octave: -1 });
    expect(PLACES.at(-1)).toEqual({ degree: 7, octave: 0 });
    expect(midis).toEqual([...midis].sort((a, b) => a - b));
    expect(new Set(midis).size).toBe(14);
    for (const degree of DEGREES) {
      expect(PLACES.filter((p) => p.degree === degree)).toHaveLength(2);
    }
  });
});

describe("keyRange", () => {
  it("spans the do an octave below the tonic to the do above it", () => {
    expect(keyRange("C")).toEqual({ low: midiOf("C3"), high: midiOf("C5") });
    for (const tonic of TONICS) {
      const { low, high } = keyRange(tonic);
      expect(high - low).toBe(24);
    }
  });

  it("holds every note of every path to do, in every key", () => {
    for (const tonic of TONICS) {
      const { low, high } = keyRange(tonic);
      for (const place of PLACES) {
        for (const step of resolution(place)) {
          const midi = midiOf(placeNote(tonic, step));
          expect(midi).toBeGreaterThanOrEqual(low);
          expect(midi).toBeLessThanOrEqual(high);
        }
      }
    }
  });
});

describe("degreeQuestion", () => {
  it("asks one of the given degrees, spelled in the key", () => {
    const question = degreeQuestion("D", [1, 3, 5], fixed(0.5));
    expect([1, 3, 5]).toContain(question.place.degree);
    expect(question.tonic).toBe("D");
    expect(question.note).toBe(placeNote("D", question.place));
  });

  it("asks every note in the same octave, G3 to F#4, whatever the key", () => {
    for (const tonic of TONICS) {
      for (const degree of DEGREES) {
        const midi = midiOf(placeNote(tonic, questionPlace(tonic, degree)));
        expect(midi).toBeGreaterThanOrEqual(midiOf(QUESTION_LOW));
        expect(midi).toBeLessThanOrEqual(midiOf(QUESTION_HIGH));
      }
    }
    const question = degreeQuestion("Bb", [5, 7], fixed(0));
    expect(question.place).toEqual(questionPlace("Bb", 5));
  });

  it("can give any degree any note of that octave, so height tells nothing", () => {
    for (const degree of DEGREES) {
      const midis = new Set(
        TONICS.map((tonic) =>
          midiOf(placeNote(tonic, questionPlace(tonic, degree))),
        ),
      );
      expect(midis.size).toBe(12);
    }
  });

  it("puts a degree above the tonic in some keys and below it in others", () => {
    for (const degree of [3, 5] as const) {
      const octaves = new Set(
        TONICS.map((tonic) => questionPlace(tonic, degree).octave),
      );
      expect(octaves).toEqual(new Set([-1, 0]));
    }
  });

  it("picks the cadence's voicing at random, each as often", () => {
    // Every pair of three evenly spread numbers, taken in turn: each voicing
    // gets its share whichever draw picks it, and whichever number gives
    // which (#192).
    const spread = [1 / 6, 3 / 6, 5 / 6];
    const voicings = spread.flatMap((first) =>
      spread.map(
        (then) => degreeQuestion("C", [2, 4], sequence(first, then)).voicing,
      ),
    );
    expect(voicings.sort()).toEqual(VOICINGS.flatMap((v) => [v, v, v]));
  });

  it("doesn't ask the previous degree straight away, from three or more", () => {
    for (const value of [0, 0.4, 0.99]) {
      const question = degreeQuestion("C", [1, 3, 5], fixed(value), 3);
      expect(question.place.degree).not.toBe(3);
    }
  });

  it("may repeat it with only two to pick from, so it isn't a giveaway", () => {
    const question = degreeQuestion("C", [1, 3], fixed(0.99), 3);
    expect(question.place.degree).toBe(3);
  });

  it("needs degrees to ask, and a random number in [0, 1)", () => {
    expect(() => degreeQuestion("C", [])).toThrow(RangeError);
    expect(() => degreeQuestion("C", [1, 3], fixed(1))).toThrow(RangeError);
  });
});

describe("otherTonic", () => {
  it("never picks the current key", () => {
    for (const value of [0, 0.5, 0.99]) {
      expect(otherTonic("C", fixed(value))).not.toBe("C");
    }
    expect(TONICS).toContain(otherTonic(undefined, fixed(0.3)));
  });
});

describe("resolution", () => {
  const degreesOf = (degree: Degree, octave: -1 | 0 | 1 = 0) =>
    resolution({ degree, octave }).map(
      ({ degree: d, octave: o }) => `${d}${o === 0 ? "" : o > 0 ? "'" : ","}`,
    );

  it("steps re, mi and fa down to do", () => {
    expect(degreesOf(2)).toEqual(["2", "1"]);
    expect(degreesOf(3)).toEqual(["3", "2", "1"]);
    expect(degreesOf(4)).toEqual(["4", "3", "2", "1"]);
  });

  it("steps so, la and ti up to the do above", () => {
    expect(degreesOf(5)).toEqual(["5", "6", "7", "1'"]);
    expect(degreesOf(6)).toEqual(["6", "7", "1'"]);
    expect(degreesOf(7)).toEqual(["7", "1'"]);
  });

  it("steps so, la and ti below the tonic up to the tonic", () => {
    expect(degreesOf(5, -1)).toEqual(["5,", "6,", "7,", "1"]);
    expect(degreesOf(7, -1)).toEqual(["7,", "1"]);
  });

  it("leaves a do where it is", () => {
    expect(degreesOf(1)).toEqual(["1"]);
    expect(degreesOf(1, 1)).toEqual(["1'"]);
  });

  it("moves one scale step at a time, never by more than a whole tone", () => {
    for (const tonic of TONICS) {
      for (const place of PLACES) {
        const midis = resolution(place).map((p) => midiOf(placeNote(tonic, p)));
        for (let i = 1; i < midis.length; i++) {
          const step = Math.abs((midis[i] ?? 0) - (midis[i - 1] ?? 0));
          expect([1, 2]).toContain(step);
        }
      }
    }
  });
});

describe("nearestPlace", () => {
  it("can play a chosen do in the octave above, a semitone from ti", () => {
    expect(nearestPlace("C", 1, midiOf("B4"))).toEqual({
      degree: 1,
      octave: 1,
    });
  });

  it("plays a chosen degree where it's nearest the note asked", () => {
    // In C: ti asked as B3 (below); do chosen is C4, not C5.
    expect(nearestPlace("C", 1, midiOf("B3"))).toEqual({
      degree: 1,
      octave: 0,
    });
    // la asked as A4; so chosen is G4, not G3.
    expect(nearestPlace("C", 5, midiOf("A4"))).toEqual({
      degree: 5,
      octave: 0,
    });
    // re has one place only.
    expect(nearestPlace("C", 2, midiOf("B4"))).toEqual({
      degree: 2,
      octave: 0,
    });
  });
});

// --- Scale groups (#155) ----------------------------------------------

describe("SCALE_DEGREES", () => {
  it("has the interval page's groups, except Locrian", () => {
    expect(DEGREE_SCALES).not.toContain("locrian");
    expect(DEGREE_SCALES).toHaveLength(12);
  });

  it("gives each group its scale's notes, do-based", () => {
    const labels = (scale: DegreeScale) =>
      SCALE_DEGREES[scale].map(degreeLabel).join(", ");
    expect(labels("major")).toBe("1 do, 2 re, 3 mi, 4 fa, 5 so, 6 la, 7 ti");
    expect(labels("minor")).toBe("1 do, 2 re, ♭3 me, 4 fa, 5 so, ♭6 le, ♭7 te");
    expect(labels("dorian")).toBe("1 do, 2 re, ♭3 me, 4 fa, 5 so, 6 la, ♭7 te");
    expect(labels("phrygian")).toBe(
      "1 do, ♭2 ra, ♭3 me, 4 fa, 5 so, ♭6 le, ♭7 te",
    );
    expect(labels("lydian")).toBe("1 do, 2 re, 3 mi, ♯4 fi, 5 so, 6 la, 7 ti");
    expect(labels("mixolydian")).toBe(
      "1 do, 2 re, 3 mi, 4 fa, 5 so, 6 la, ♭7 te",
    );
    expect(labels("harmonic-minor")).toBe(
      "1 do, 2 re, ♭3 me, 4 fa, 5 so, ♭6 le, 7 ti",
    );
    expect(labels("melodic-minor")).toBe(
      "1 do, 2 re, ♭3 me, 4 fa, 5 so, 6 la, 7 ti",
    );
    expect(labels("major-pentatonic")).toBe("1 do, 2 re, 3 mi, 5 so, 6 la");
    expect(labels("minor-pentatonic")).toBe("1 do, ♭3 me, 4 fa, 5 so, ♭7 te");
    expect(labels("blues")).toBe("1 do, ♭3 me, 4 fa, ♭5 se, 5 so, ♭7 te");
    expect(SCALE_DEGREES.chromatic).toHaveLength(12);
    expect(SCALE_DEGREES.chromatic).toContain("b5");
    expect(SCALE_DEGREES.chromatic).not.toContain("#4");
  });

  it("matches Tonal's scale in every group, by sound", () => {
    for (const scale of DEGREE_SCALES) {
      const tonal = Scale.get(`C ${scale.replace("-", " ")}`).notes.map((n) =>
        Note.chroma(n),
      );
      const ours = SCALE_DEGREES[scale].map((d) =>
        Note.chroma(placeNote("C", { degree: d, octave: 0 })),
      );
      expect(ours).toEqual(tonal);
    }
  });

  it("sorts the groups into major and minor by their 3rd", () => {
    const minor = DEGREE_SCALES.filter(isMinorScale);
    expect(minor).toEqual([
      "minor",
      "dorian",
      "phrygian",
      "harmonic-minor",
      "melodic-minor",
      "minor-pentatonic",
      "blues",
    ]);
  });
});

describe("keyTonic", () => {
  it("keeps the major-key names for Major", () => {
    expect(TONICS.map((t) => keyTonic(t, "major"))).toEqual([...TONICS]);
  });

  it("names minor keys as sheet music does", () => {
    expect(TONICS.map((t) => keyTonic(t, "minor"))).toEqual(
      "C C# D Eb E F F# G G# A Bb B".split(" "),
    );
  });

  it("avoids double sharps and flats in every group but Chromatic", () => {
    for (const scale of DEGREE_SCALES.filter((s) => s !== "chromatic")) {
      for (const tonic of TONICS) {
        const key = keyTonic(tonic, scale);
        for (const degree of SCALE_DEGREES[scale]) {
          const note = placeNote(key, { degree, octave: 0 });
          expect(
            Note.get(note).acc.length,
            `${note} in ${key} ${scale}`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
    expect(keyTonic("Ab", "harmonic-minor")).toBe("Ab");
    expect(keyTonic("Db", "minor")).toBe("C#");
  });

  it("uses a double accidental in Chromatic only where no name avoids it", () => {
    const doubled = TONICS.filter((tonic) =>
      SCALE_DEGREES.chromatic.some(
        (degree) =>
          Note.get(
            placeNote(keyTonic(tonic, "chromatic"), { degree, octave: 0 }),
          ).acc.length > 1,
      ),
    );
    expect(doubled).toEqual(["Eb", "Ab"]);
  });

  it("spells each degree with its own letter, at its own pitch", () => {
    const letters = "CDEFGAB";
    for (const scale of DEGREE_SCALES) {
      for (const tonic of TONICS) {
        const key = keyTonic(tonic, scale);
        expect(Note.chroma(key)).toBe(Note.chroma(tonic));
        for (const degree of SCALE_DEGREES[scale]) {
          const note = placeNote(key, { degree, octave: 0 });
          const letter =
            letters[
              (letters.indexOf(key.charAt(0)) + degreeNumber(degree) - 1) % 7
            ];
          expect(note.charAt(0)).toBe(letter);
          expect(midiOf(note) - midiOf(tonicNote(key))).toBe(semitones(degree));
        }
      }
    }
  });

  it("names the key with its group", () => {
    expect(keyName("C#", "minor")).toBe("C♯ minor");
    expect(keyName("A", "harmonic-minor")).toBe("A harmonic minor");
    expect(displayNote("F##")).toBe("F𝄪");
    expect(displayNote("Bbb")).toBe("B𝄫");
  });
});

describe("switchDegrees", () => {
  it("keeps the same note, else the same number", () => {
    expect(switchDegrees([1, 3, 5], "minor")).toEqual([1, "b3", 5]);
    expect(switchDegrees([1, "b3", 5], "major")).toEqual([1, 3, 5]);
    expect(switchDegrees([1, "b5", 5], "chromatic")).toEqual([1, "b5", 5]);
    expect(switchDegrees([1, 3, "#4", 5], "chromatic")).toEqual([
      1,
      3,
      "b5",
      5,
    ]);
  });

  it("adds the new group's own note", () => {
    expect(switchDegrees([1, "b3", 5], "dorian")).toEqual([1, "b3", 5, 6]);
    expect(switchDegrees([1, 3, 5], "lydian")).toEqual([1, 3, "#4", 5]);
    expect(switchDegrees([1, 3, 5], "mixolydian")).toEqual([1, 3, 5, "b7"]);
    expect(switchDegrees([1, 3, 5], "phrygian")).toEqual([1, "b2", "b3", 5]);
    expect(switchDegrees([1, 3, 5], "blues")).toEqual([1, "b3", "b5", 5]);
    for (const scale of DEGREE_SCALES) {
      for (const own of OWN_DEGREES[scale] ?? []) {
        expect(switchDegrees(STARTING_DEGREES, scale)).toContain(own);
      }
    }
  });

  it("starts from the tonic chord when fewer than two are left", () => {
    expect(switchDegrees([2, 6], "minor-pentatonic")).toEqual([1, "b3", 5]);
    expect(switchDegrees([2, 6], "major-pentatonic")).toEqual([2, 6]);
    // The group's own note stays, with the tonic chord (Codex, #157).
    expect(switchDegrees([2, 6], "blues")).toEqual([1, "b3", "b5", 5]);
  });

  it("only ever gives the new group's own degrees, in order", () => {
    for (const from of DEGREE_SCALES) {
      for (const to of DEGREE_SCALES) {
        const switched = switchDegrees(SCALE_DEGREES[from], to);
        expect(SCALE_DEGREES[to].filter((d) => switched.includes(d))).toEqual(
          switched,
        );
        expect(switched.length).toBeGreaterThanOrEqual(2);
      }
    }
  });
});

describe("resolution in other groups", () => {
  const path = (degree: Degree, scale: DegreeScale) =>
    resolution({ degree, octave: 0 }, scale).map((p) => p.degree);

  it("steps through the group's own notes", () => {
    expect(path("b6", "minor")).toEqual(["b6", "b7", 1]);
    expect(path("b3", "minor")).toEqual(["b3", 2, 1]);
    expect(path("#4", "lydian")).toEqual(["#4", 5, 6, 7, 1]);
    expect(path("b5", "blues")).toEqual(["b5", 4, "b3", 1]);
    expect(path("b6", "harmonic-minor")).toEqual(["b6", 7, 1]);
    expect(path(4, "minor-pentatonic")).toEqual([4, "b3", 1]);
    expect(path("b2", "phrygian")).toEqual(["b2", 1]);
    expect(path(6, "major-pentatonic")).toEqual([6, 1]);
  });

  it("takes the tritone the way it's spelled: fi up, se down", () => {
    expect(path("#4", "lydian")[1]).toBe(5);
    expect(path("b5", "blues")[1]).toBe(4);
    expect(path("b5", "chromatic")).toEqual(["b5", 4, 3, 2, 1]);
  });

  it("goes on through the major scale's notes in Chromatic", () => {
    expect(path("b6", "chromatic")).toEqual(["b6", 6, 7, 1]);
    expect(path("b3", "chromatic")).toEqual(["b3", 2, 1]);
  });

  it("ends on a do, through notes of the group, in every group", () => {
    for (const scale of DEGREE_SCALES) {
      const steps =
        scale === "chromatic" ? SCALE_DEGREES.major : SCALE_DEGREES[scale];
      for (const degree of SCALE_DEGREES[scale]) {
        const [first, ...rest] = resolution({ degree, octave: 0 }, scale);
        expect(first?.degree).toBe(degree);
        expect(rest.at(-1)?.degree ?? degree).toBe(1);
        for (const step of rest) expect(steps).toContain(step.degree);
      }
    }
  });
});

describe("questions in other groups", () => {
  it("sound in the question octave, in every group and key", () => {
    for (const scale of DEGREE_SCALES) {
      for (const tonic of TONICS) {
        const key = keyTonic(tonic, scale);
        for (const degree of SCALE_DEGREES[scale]) {
          const midi = midiOf(placeNote(key, questionPlace(key, degree)));
          expect(midi).toBeGreaterThanOrEqual(midiOf(QUESTION_LOW));
          expect(midi).toBeLessThanOrEqual(midiOf(QUESTION_HIGH));
        }
      }
    }
  });

  it("carry their group", () => {
    const question = degreeQuestion(
      "C#",
      [1, "b3"],
      fixed(0.9),
      undefined,
      "minor",
    );
    expect(question.scale).toBe("minor");
    expect(question.note).toBe("E4");
  });
});

describe("stats rows", () => {
  it("count ♯4 with ♭5, and name that row for both", () => {
    expect(statDegree("#4")).toBe("b5");
    expect(statDegree("b3")).toBe("b3");
    expect(STAT_DEGREES).toHaveLength(12);
    expect(statLabel("b5")).toBe("♯4/♭5 fi/se");
    expect(statLabel("b3")).toBe("♭3 me");
  });
});

// --- Octaves (#156) -----------------------------------------------------

describe("questions in the low and high octaves", () => {
  const windows = {
    low: ["G2", "F#3"],
    middle: ["G3", "F#4"],
    high: ["G4", "F#5"],
  } as const;

  it("sound in their octave-wide window, in every group and key", () => {
    for (const register of REGISTERS) {
      const [low, high] = windows[register];
      for (const scale of DEGREE_SCALES) {
        for (const tonic of TONICS) {
          const key = keyTonic(tonic, scale);
          for (const degree of SCALE_DEGREES[scale]) {
            const midi = midiOf(
              placeNote(key, questionPlace(key, degree, register)),
            );
            expect(midi).toBeGreaterThanOrEqual(midiOf(low));
            expect(midi).toBeLessThanOrEqual(midiOf(high));
          }
        }
      }
    }
  });

  it("put each degree on each of the 12 pitches once across keys", () => {
    for (const register of REGISTERS) {
      for (const degree of SCALE_DEGREES.chromatic) {
        const pitches = TONICS.map((tonic) =>
          midiOf(placeNote(tonic, questionPlace(tonic, degree, register))),
        );
        expect(new Set(pitches.map((m) => m % 12)).size).toBe(12);
      }
    }
  });

  it(
    "keep paths and the keyboard's range in the samples",
    { timeout: EXHAUSTIVE_TIMEOUT },
    () => {
      for (const register of REGISTERS) {
        for (const scale of DEGREE_SCALES) {
          for (const tonic of TONICS) {
            const key = keyTonic(tonic, scale);
            const { low, high } = keyRange(key, register);
            for (const degree of SCALE_DEGREES[scale]) {
              for (const step of resolution(
                questionPlace(key, degree, register),
                scale,
              )) {
                const midi = midiOf(placeNote(key, step));
                expect(midi).toBeGreaterThanOrEqual(
                  Math.max(low, midiOf("C2")),
                );
                expect(midi).toBeLessThanOrEqual(Math.min(high, midiOf("C6")));
              }
            }
          }
        }
      }
    },
  );

  it("reach the window's edges as expected (#156's review)", () => {
    const low = resolution(questionPlace("D", 4, "low")).map((p) =>
      placeNote("D", p),
    );
    expect(low).toEqual(["G2", "F#2", "E2", "D2"]);
    const high = resolution(questionPlace("B", 5, "high")).map((p) =>
      placeNote("B", p),
    );
    expect(high).toEqual(["F#5", "G#5", "A#5", "B5"]);
  });

  it("compare a chosen degree in the question's octave", () => {
    const asked = midiOf(placeNote("C", questionPlace("C", 7, "low")));
    const place = nearestPlace("C", 1, asked, "low");
    expect(placeNote("C", place)).toBe("C3");
  });

  it("carry their octave", () => {
    const q = degreeQuestion(
      "C",
      [1, 3],
      fixed(0.9),
      undefined,
      "major",
      "high",
    );
    expect(q.register).toBe("high");
    expect(q.note).toBe("E5");
  });
});
