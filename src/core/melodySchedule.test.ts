import { describe, expect, it } from "vitest";
import { cadenceEvents, NOTE_START, QUARTER } from "./degreeSchedule";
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
  notes: [3, 2, 2, 1],
  introduce: false,
};

describe("Melodies playback", () => {
  it("keeps the cadence, then cues the first note of the question once", () => {
    const initial = questionPlayback({ question, hearings: 0 });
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
    expect(initial.cues.every((c) => c.label === null)).toBe(true);
  });

  it("labels both examples before the cadence and skips them on replay", () => {
    MELODY_STEPS.forEach((step, index) => {
      const q = { ...question, step: index + 1, introduce: true };
      const first = questionPlayback({ question: q, hearings: 0 });
      const labels = step.examples.flat().map(melodyLabel);
      expect(
        first.cues.filter((c) => c.slot === null).map((c) => c.label),
      ).toEqual(labels);
      expect(first.cues.filter((c) => c.slot === 0)).toHaveLength(1);
      const lastExample = first.events[labels.length - 1];
      const chord = first.events[labels.length];
      if (!chord || !lastExample) throw new Error("missing cadence");
      expect(chord.time).toBeGreaterThan(
        lastExample.time + lastExample.duration,
      );
      expect(first.cues[labels.length]?.start).toBeCloseTo(
        chord.time + NOTE_START,
      );
      expect(questionPlayback({ question: q, hearings: 1 })).toEqual(
        tunePlayback(q),
      );
    });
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
        const { events } = questionPlayback({ question: q, hearings: 0 });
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
