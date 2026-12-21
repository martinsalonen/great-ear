import { describe, expect, it } from "vitest";
import {
  cadenceEvents,
  COMPARE_GAP,
  NOTE_START,
  QUARTER,
} from "./degreeSchedule";
import { VOICINGS, midiOf, tonicNote } from "./degrees";
import { TONICS } from "./intervals";
import { MELODY_DEGREES, MELODY_STEPS, melodyLabel } from "./melodies";
import { type MelodyQuestion } from "./melodyQuiz";
import { questionPlayback, tunePlayback, notePlayback } from "./melodySchedule";

const question: MelodyQuestion = {
  tonic: "C",
  voicing: 0,
  step: 2,
  drill: "practice",
  courseWasComplete: false,
  notes: [3, 2, 2, 1],
  introduce: false,
};

describe("Melodies playback", () => {
  it("keeps the cadence, then cues the first note of the question once", () => {
    const initial = questionPlayback({
      question,
      hearings: 0,
      lastResult: null,
    });
    const cadence = cadenceEvents(question);
    expect(initial.events.slice(0, cadence.length)).toEqual(cadence);
    expect(initial.events.slice(cadence.length).map((e) => e.note)).toEqual([
      "E4",
      "D4",
      "D4",
      "C4",
    ]);
    expect(initial.cues.map((c) => c.slot)).toEqual([0, 1, 2, 3]);
    expect(initial.cues[0]?.start).toBe(NOTE_START);
    expect(initial.hearingAt).toBe(NOTE_START);
    expect(initial.cues.every((c) => c.label === null)).toBe(true);
  });

  it("establishes the key before both labelled examples and skips them on replay", () => {
    MELODY_STEPS.forEach((step, index) => {
      const q = {
        ...question,
        tonic: "Eb" as const,
        step: index + 1,
        introduce: true,
      };
      const first = questionPlayback({
        question: q,
        hearings: 0,
        lastResult: null,
      });
      const cadence = cadenceEvents(q);
      expect(first.events.slice(0, cadence.length)).toEqual(cadence);
      expect(first.cues[0]?.start).toBe(NOTE_START);
      const labels = step.examples.flat().map(melodyLabel);
      expect(
        first.cues.filter((c) => c.slot === null).map((c) => c.label),
      ).toEqual(labels);
      expect(first.cues.filter((c) => c.slot === 0)).toHaveLength(1);
      const examples = first.events.slice(
        cadence.length,
        cadence.length + labels.length,
      );
      if (q.step === 3) {
        expect(examples.slice(0, 3).map((e) => e.note)).toEqual([
          "G4",
          "Ab4",
          "G4",
        ]);
      }
      const lastExample = examples.at(-1);
      if (!lastExample) throw new Error("missing example");
      expect(first.hearingAt).toBeCloseTo(
        lastExample.time + lastExample.duration + COMPARE_GAP,
      );
      expect(first.cues[labels.length]?.start).toBe(first.hearingAt);
      expect(first.events[cadence.length + labels.length]?.time).toBe(
        first.hearingAt,
      );
      expect(
        questionPlayback({ question: q, hearings: 1, lastResult: null }),
      ).toEqual({ ...tunePlayback(q), hearingAt: 0 });
    });
  });

  it("never charges a hearing for comparisons, even from slot zero", () => {
    expect(notePlayback(question, 3, 0).hearingAt).toBeNull();
    expect(tunePlayback(question).hearingAt).toBeNull();
    expect(tunePlayback(question, [3, 1, 2, 1]).hearingAt).toBeNull();
    expect(
      questionPlayback({
        question,
        hearings: 2,
        lastResult: { correct: [true, false, true, true], perfect: false },
      }).hearingAt,
    ).toBeNull();
  });

  it("keeps the whole octave ascending and within sample range in all keys", () => {
    for (const tonic of TONICS) {
      const root = midiOf(tonicNote(tonic));
      for (const voicing of VOICINGS) {
        const q = {
          ...question,
          tonic,
          voicing,
          step: 9,
          notes: MELODY_DEGREES,
        };
        const { events } = questionPlayback({
          question: q,
          hearings: 0,
          lastResult: null,
        });
        expect(events.slice(-8).map((e) => e.midi - root)).toEqual([
          0, 2, 4, 5, 7, 9, 11, 12,
        ]);
        expect(events.every((e) => e.midi >= 36 && e.midi <= 84)).toBe(true);
      }
    }
    expect(
      tunePlayback({ ...question, tonic: "F#" }, [7, 8]).events.map(
        (e) => e.note,
      ),
    ).toEqual(["E#5", "F#5"]);
    expect(melodyLabel(8)).toBe("8 upper do");
  });

  it("separates repeated notes, holds the ending and compares at the original tempo", () => {
    const replay = tunePlayback(question);
    const answer = tunePlayback(question, [3, 1, 2, 1]);
    expect(answer.events.map((e) => e.note)).toEqual(["E4", "C4", "D4", "C4"]);
    expect(answer.cues).toEqual(replay.cues);
    expect(answer.end).toBe(replay.end);
    replay.events.forEach((event, i) => {
      expect(event.time).toBe(i * QUARTER);
      expect(replay.cues[i]?.start).toBe(event.time);
      expect(answer.events[i]?.duration).toBe(event.duration);
      if (i < 3) expect(event.duration).toBeLessThan(QUARTER);
      else {
        expect(event.duration).toBeGreaterThan(QUARTER);
        expect(replay.end).toBe(event.time + event.duration);
      }
    });
    const slot = notePlayback(question, 2, 1);
    expect(slot.events.map((e) => e.note)).toEqual(["D4"]);
    expect(slot.cues).toEqual([{ start: 0, slot: 1, label: null }]);
  });
});
