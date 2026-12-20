import { describe, expect, it } from "vitest";
import { Chord, Note } from "tonal";
import {
  CHORD_QUALITIES,
  GROUP_QUALITIES,
  QUALITY_INFO,
  chordNotes,
  chordQuestion,
  chordSymbol,
  differenceText,
  displayNote,
  displayNoteInOctave,
  groupInversions,
  lowestNote,
  midiOf,
  notesText,
  otherRoot,
  placement,
  playedInversion,
  qualityIntervals,
  questionNotes,
  type ChordGroup,
  type ChordQuality,
  type ChordSound,
} from "./chords";
import { TONICS } from "./intervals";

const fixed = (value: number) => () => value;

it("omits the octave and keeps the accidental in a chord note", () => {
  expect(displayNote("Bb3")).toBe("B♭");
  expect(displayNote("F##4")).toBe("F𝄪");
  expect(displayNote("Bbb")).toBe("B𝄫");
});

describe("the qualities", () => {
  it("are Tonal's chord types, in two groups", () => {
    for (const quality of CHORD_QUALITIES) {
      expect(Chord.getChord(quality, "C").empty).toBe(false);
    }
    expect(GROUP_QUALITIES.triads.map((q) => QUALITY_INFO[q].label)).toEqual([
      "Major",
      "Minor",
      "Diminished",
      "Augmented",
    ]);
    expect(GROUP_QUALITIES.sevenths.map((q) => QUALITY_INFO[q].label)).toEqual([
      "Major 7th",
      "Minor 7th",
      "Dominant 7th",
      "Half-diminished 7th",
      "Diminished 7th",
    ]);
  });

  it("are spelled from the root, doubles included (#161's review)", () => {
    const spelled = (root: string, q: (typeof CHORD_QUALITIES)[number]) =>
      notesText(chordNotes(root, 3, q, 0));
    expect(spelled("F#", "aug")).toBe("F♯ A♯ C𝄪");
    expect(spelled("C", "dim7")).toBe("C E♭ G♭ B𝄫");
    expect(spelled("C", "m7b5")).toBe("C E♭ G♭ B♭");
    expect(spelled("Bb", "7")).toBe("B♭ D F A♭");
    expect(chordSymbol("F#", "aug")).toBe("F♯+");
    expect(chordSymbol("C", "m7b5")).toBe("Cø7");
  });

  it("match Tonal's chords in every root", () => {
    for (const root of TONICS) {
      for (const quality of CHORD_QUALITIES) {
        expect(chordNotes(root, 3, quality, 0).map(Note.pitchClass)).toEqual(
          Chord.getChord(quality, root).notes,
        );
      }
    }
  });
});

describe("inversions", () => {
  it("put the 3rd, 5th or 7th in the bass", () => {
    expect(chordNotes("C", 3, "M", 1)).toEqual(["E3", "G3", "C4"]);
    expect(chordNotes("C", 3, "M", 2)).toEqual(["G3", "C4", "E4"]);
    expect(chordNotes("C", 3, "7", 3)).toEqual(["Bb3", "C4", "E4", "G4"]);
  });

  it("put the added 6th in the bass in third inversion (#71)", () => {
    expect(chordNotes("C", 3, "6", 3)).toEqual(["A3", "C4", "E4", "G4"]);
    expect(chordNotes("C", 3, "m6", 3)).toEqual(["A3", "C4", "Eb4", "G4"]);
  });
});

describe("placement (#161's review)", () => {
  it("is chosen for every quality asked, before the quality", () => {
    // A major's second inversion in octave 4 reaches C♯6; A minor C6.
    expect(placement("A", 4, 2, ["m"])).toBe(0);
    expect(placement("A", 4, 2, ["M", "m"])).toBe(-1);
  });

  it("keeps every chord between C3 and C6, the same for every quality", () => {
    const groups: ChordGroup[] = ["triads", "sevenths"];
    for (const group of groups) {
      const qualities = GROUP_QUALITIES[group];
      for (const root of TONICS) {
        for (const octave of [3, 4] as const) {
          for (let inversion = 0; inversion < 4; inversion++) {
            const q = chordQuestion(root, octave, qualities, "together", [0]);
            const shift = placement(root, octave, inversion, qualities);
            for (const quality of qualities) {
              const notes = questionNotes(
                { ...q, inversion, shift, quality },
                quality,
              );
              for (const note of notes) {
                expect(midiOf(note)).toBeGreaterThanOrEqual(midiOf("C3"));
                expect(midiOf(note)).toBeLessThanOrEqual(midiOf("C6"));
              }
            }
          }
        }
      }
    }
  });
});

describe("chordQuestion", () => {
  it("picks root position, or an inversion when any is allowed", () => {
    // Twelve evenly spread numbers: each allowed inversion gets its share,
    // whichever number gives which (#192).
    const spread = Array.from({ length: 12 }, (_, i) => (i + 0.5) / 12);
    const asked = (
      qualities: readonly ChordQuality[],
      sound: ChordSound,
      inversions: readonly number[],
    ) =>
      spread.map((value) =>
        chordQuestion("C", 3, qualities, sound, inversions, fixed(value)),
      );
    const root = asked(["M", "m"], "together", [0]);
    expect(root.map(({ inversion }) => inversion)).toEqual(Array(12).fill(0));
    // A triad has no 3rd inversion.
    const any = asked(["M", "m"], "together", [0, 1, 2, 3]);
    expect(any.map(({ inversion }) => inversion).sort()).toEqual([
      0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2,
    ]);
    const sevenths = asked(["maj7", "m7"], "broken", [0, 1, 2, 3]);
    expect(sevenths.map(({ inversion }) => inversion).sort()).toEqual([
      0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3,
    ]);
    for (const question of sevenths) expect(question.sound).toBe("broken");
  });

  it("doesn't ask the same quality twice running, from three or more", () => {
    for (const value of [0, 0.3, 0.6, 0.99]) {
      const q = chordQuestion(
        "C",
        3,
        ["M", "m", "dim"],
        "together",
        [0],
        fixed(value),
        "m",
      );
      expect(q.quality).not.toBe("m");
    }
  });

  it("weighs a quality that needs practice", () => {
    let dim = 0;
    let seed = 1;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    for (let i = 0; i < 400; i++) {
      const q = chordQuestion(
        "C",
        3,
        GROUP_QUALITIES.triads,
        "together",
        [0],
        random,
        undefined,
        (quality) => (quality === "dim" ? 4 : 1),
      );
      if (q.quality === "dim") dim++;
    }
    expect(dim / 400).toBeGreaterThan(0.45);
  });
});

describe("otherRoot", () => {
  it("never repeats the current root", () => {
    for (const value of [0, 0.5, 0.99]) {
      expect(otherRoot("C", fixed(value))).not.toBe("C");
    }
  });
});

describe("differenceText", () => {
  it("names the chord member that moves, from Tonal's intervals", () => {
    expect(differenceText("m", "dim")).toBe("the 5th falls a semitone");
    expect(differenceText("M", "aug")).toBe("the 5th rises a semitone");
    expect(differenceText("maj7", "7")).toBe("the 7th falls a semitone");
    expect(differenceText("m7b5", "dim7")).toBe("the 7th falls a semitone");
    expect(differenceText("M", "m")).toBe("the 3rd falls a semitone");
  });
});

describe("the groups behind More (#161)", () => {
  it("add sus chords, 6ths and more sevenths, from Tonal", () => {
    expect(GROUP_QUALITIES.sus.map((q) => QUALITY_INFO[q].label)).toEqual([
      "Suspended 2nd",
      "Suspended 4th",
    ]);
    expect(GROUP_QUALITIES.sixths.map((q) => QUALITY_INFO[q].label)).toEqual([
      "Major 6th",
      "Minor 6th",
    ]);
    expect(GROUP_QUALITIES.more7.map((q) => QUALITY_INFO[q].label)).toEqual([
      "Minor-major 7th",
      "Dominant 7th ♯5",
      "Major 7th ♯5",
      "Diminished-major 7th",
    ]);
    expect(chordSymbol("C", "7#5")).toBe("C7(♯5)");
    expect(notesText(chordNotes("C", 3, "maj7#5", 0))).toBe("C E G♯ B");
    expect(notesText(chordNotes("C", 3, "7#5", 0))).toBe("C E G♯ B♭");
    expect(notesText(chordNotes("C", 3, "oM7", 0))).toBe("C E♭ G♭ B");
    expect(notesText(chordNotes("C", 3, "mMaj7", 0))).toBe("C E♭ G B");
  });

  it("keep every group's chords the same size, so counting notes can't tell", () => {
    for (const qualities of Object.values(GROUP_QUALITIES)) {
      const sizes = new Set(qualities.map((q) => qualityIntervals(q).length));
      expect(sizes.size).toBe(1);
    }
  });

  it("never ask a chord that sounds like another quality in the group", () => {
    // Every quality, in every inversion it's played in, measured from its
    // lowest note: no two qualities of a group may match.
    for (const qualities of Object.values(GROUP_QUALITIES)) {
      const seen = new Map<string, string>();
      for (const quality of qualities) {
        for (const inversion of [0, 1, 2, 3]) {
          const q = {
            root: "C" as const,
            octave: 3 as const,
            quality,
            inversion,
            shift: 0 as const,
            sound: "together" as const,
          };
          const midis = questionNotes(q).map(midiOf);
          const shape = midis.map((m) => m - (midis[0] ?? 0)).join(",");
          const other = seen.get(shape);
          if (other !== undefined) expect(other).toBe(quality);
          seen.set(shape, quality);
        }
      }
    }
  });

  it("play suspended chords in root position only", () => {
    const q = chordQuestion(
      "C",
      3,
      ["sus2", "sus4"],
      "together",
      [2],
      () => 0.1,
    );
    expect(questionNotes(q).map(Note.pitchClass)[0]).toBe("C");
  });

  it("choose among the inversions allowed", () => {
    for (const value of [0, 0.5, 0.99]) {
      const q = chordQuestion(
        "C",
        3,
        ["M", "m"],
        "together",
        [1, 3],
        () => value,
      );
      // A triad has no 3rd inversion: only the 1st is left.
      expect(q.inversion).toBe(1);
    }
  });
});

describe("groupInversions and placement (#162's review)", () => {
  it("offer each group the inversions its chords have", () => {
    expect(groupInversions("triads")).toEqual([0, 1, 2]);
    expect(groupInversions("sevenths")).toEqual([0, 1, 2, 3]);
    expect(groupInversions("sixths")).toEqual([0, 1, 2, 3]);
    expect(groupInversions("sus")).toEqual([0]);
  });

  it("refuses to place chords where even an octave down won't fit", () => {
    expect(() => placement("B", 6, 3, ["maj7"])).toThrow(RangeError);
  });
});

describe("the keyboard after an answer (#23)", () => {
  const question = {
    root: "C",
    octave: 3,
    quality: "M",
    inversion: 1,
    shift: 0,
    sound: "together",
  } as const;

  it("names a key's note with its octave", () => {
    expect(displayNoteInOctave("Eb4")).toBe("E♭4");
    expect(displayNoteInOctave("B##3")).toBe("B𝄪3");
  });

  it("starts on the lowest note of any chord that can be heard", () => {
    // 1st inversion: major's lowest is E3, minor's E♭3.
    expect(lowestNote(question, ["M"])).toBe(midiOf("E3"));
    expect(lowestNote(question, ["M", "m"])).toBe(midiOf("Eb3"));
    // The chord asked counts even if it's no longer chosen.
    expect(lowestNote({ ...question, quality: "m" }, ["M"])).toBe(
      midiOf("Eb3"),
    );
  });

  it("knows the inversion a quality is really played in", () => {
    expect(playedInversion("M", 3)).toBe(2);
    expect(playedInversion("7", 3)).toBe(3);
    expect(playedInversion("sus4", 2)).toBe(0);
  });
});
