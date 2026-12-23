import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Midi, Note } from "tonal";
import { chordEvents } from "../core/chordSchedule";
import {
  ALL_INTERVALS,
  OCTAVES,
  TONICS,
  intervalQuestion,
  rootNote,
} from "../core/intervals";
import { questionEvents, type NoteEvent } from "../core/schedule";

// A stand-in for Tone.js that records what the piano asks of it. No sound,
// no Web Audio: the tests check the piano's own logic.
const tone = vi.hoisted(() => {
  class FakeBuffers {
    constructor(readonly options: { urls: Record<string, string> }) {
      tone.buffers.push(this);
    }
    get(note: string) {
      return `decoded ${note}`;
    }
  }
  class FakeSampler {
    readonly volume = { linearRampTo: vi.fn() };
    readonly triggerAttackRelease = vi.fn();
    readonly dispose = vi.fn();
    constructor(
      readonly options: { urls: Record<string, unknown>; release: number },
    ) {
      tone.samplers.push(this);
    }
    toDestination() {
      return this;
    }
  }
  return {
    buffers: [] as FakeBuffers[],
    samplers: [] as FakeSampler[],
    FakeBuffers,
    FakeSampler,
    start: vi.fn(() => Promise.resolve()),
    draw: { schedule: vi.fn(), cancel: vi.fn() },
  };
});

vi.mock("tone", () => ({
  start: tone.start,
  loaded: () => Promise.resolve(),
  now: () => 10,
  immediate: () => 9.9,
  Frequency: (midi: number) => ({ toNote: () => `midi ${midi}` }),
  ToneAudioBuffers: tone.FakeBuffers,
  Sampler: tone.FakeSampler,
  getDraw: () => tone.draw,
}));

const events: NoteEvent[] = [
  { note: "C4", midi: 60, time: 0, duration: 0.9 },
  { note: "E4", midi: 64, time: 1, duration: 0.9 },
];

// A fresh copy of the module for each test, so none starts with a piano
// that an earlier test loaded.
async function pianoModule() {
  return import("./piano");
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  tone.buffers.length = 0;
  tone.samplers.length = 0;
  tone.start.mockClear();
  tone.draw.schedule.mockClear();
  tone.draw.cancel.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

it("keeps every interval note within 1.5 semitones of a piano sample (#4)", async () => {
  const { SAMPLE_URLS } = await pianoModule();
  const samples = Object.keys(SAMPLE_URLS).map(
    (note) => Note.midi(note) ?? NaN,
  );
  // Descending plays the same pitches in reverse order.
  for (const root of TONICS) {
    for (const octave of OCTAVES) {
      const from = rootNote({ root, octave });
      for (const { name } of ALL_INTERVALS) {
        const question = intervalQuestion(from, name, "ascending", true);
        for (const { note, midi } of questionEvents(question)) {
          const nearest = Math.min(
            ...samples.map((sample) => Math.abs(midi - sample)),
          );
          expect(nearest, note).toBeLessThanOrEqual(1.5);
        }
      }
    }
  }
});

describe("loadPiano", () => {
  it("loads the samples once, however often it's called", async () => {
    const { loadPiano, SAMPLE_URLS } = await pianoModule();
    const piano = await loadPiano();
    expect(await loadPiano()).toBe(piano);
    expect(tone.start).toHaveBeenCalledTimes(1);
    expect(tone.buffers).toHaveLength(1);
    expect(tone.buffers[0]?.options.urls).toEqual(SAMPLE_URLS);
  });

  it("tries again on the next call after a failed load", async () => {
    const { loadPiano, stopPiano } = await pianoModule();
    tone.start.mockRejectedValueOnce(new Error("not allowed"));
    await expect(loadPiano()).rejects.toThrow("not allowed");
    stopPiano(); // still nothing loaded to stop

    await loadPiano();
    expect(tone.start).toHaveBeenCalledTimes(2);
    expect(tone.buffers).toHaveLength(1);
  });
});

describe("play", () => {
  it("fits the longest broken chord note and its fade into a three-second sample", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    // Tone plays the C4 sample one semitone faster for C♯4.
    const chord = chordEvents(["C#4", "E4", "G#4", "B4"], "broken");
    piano.play(chord);
    const held = Math.max(...chord.map((event) => event.duration));
    const rate = Midi.midiToFreq(61) / Midi.midiToFreq(60);
    const release = tone.samplers[0]!.options.release;
    expect((held + release) * rate).toBeLessThan(3);
  });

  it("schedules the notes on a sampler over the decoded samples", async () => {
    const { loadPiano, SAMPLE_URLS } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events);

    expect(tone.samplers).toHaveLength(1);
    const [sampler] = tone.samplers;
    // Every sample, already decoded: nothing is downloaded again.
    expect(sampler?.options.urls).toEqual(
      Object.fromEntries(
        Object.keys(SAMPLE_URLS).map((note) => [note, `decoded ${note}`]),
      ),
    );
    // From Tone.now() (10), after the 0.05 s lead time.
    expect(sampler?.triggerAttackRelease.mock.calls).toEqual([
      ["midi 60", 0.9, 10.05],
      ["midi 64", 0.9, 11.05],
    ]);
  });

  it("strikes notes with the velocity an event gives", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    piano.play([
      { note: "C4", midi: 60, time: 0, duration: 1.5, velocity: 0.7 },
      { note: "G4", midi: 67, time: 0, duration: 1.5, velocity: 0.7 },
    ]);
    const [sampler] = tone.samplers;
    expect(sampler?.triggerAttackRelease.mock.calls).toEqual([
      ["midi 60", 1.5, 10.05, 0.7],
      ["midi 67", 1.5, 10.05, 0.7],
    ]);
  });

  it("stops the previous playback first, on a new sampler", async () => {
    const { loadPiano, FADE_OUT } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events);
    piano.play(events);

    expect(tone.samplers).toHaveLength(2);
    const [first, second] = tone.samplers;
    expect(first?.volume.linearRampTo).toHaveBeenCalledWith(
      -Infinity,
      FADE_OUT,
      9.9,
    );
    expect(second?.volume.linearRampTo).not.toHaveBeenCalled();
    expect(second?.triggerAttackRelease).toHaveBeenCalledTimes(2);
  });
});

describe("cues", () => {
  it("runs each cue at its note's moment on the audio clock", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    const first = vi.fn();
    const second = vi.fn();
    piano.play(events, [
      { time: 0, run: first },
      { time: 1, run: second },
    ]);
    // From Tone.now() (10), after the same 0.05 s lead time as the notes.
    expect(tone.draw.schedule.mock.calls).toEqual([
      [first, 10.05],
      [second, 11.05],
    ]);
  });

  it("cancels the cues still to come when the playback stops", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events, [{ time: 1, run: vi.fn() }]);
    tone.draw.cancel.mockClear();
    piano.stop();
    expect(tone.draw.cancel).toHaveBeenCalledWith(0);
  });
});

describe("stop", () => {
  it("only lets a playback cancel its own sound and cues", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    const first = piano.play(events);
    const second = piano.play(events);
    expect(second.start).toBe(10.05);
    tone.draw.cancel.mockClear();
    first.stop();
    const sampler = tone.samplers[1];
    expect(sampler?.volume.linearRampTo).not.toHaveBeenCalled();
    expect(tone.draw.cancel).not.toHaveBeenCalled();
    second.stop();
    expect(sampler?.volume.linearRampTo).toHaveBeenCalledTimes(1);
    expect(tone.draw.cancel).toHaveBeenCalledWith(0);
  });

  it("fades out over 50 ms, then disposes of the sampler", async () => {
    const { loadPiano, FADE_OUT } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events);
    piano.stop();

    const [sampler] = tone.samplers;
    expect(FADE_OUT).toBe(0.05);
    // From the audio clock's present (Tone.immediate()), not Tone.now().
    expect(sampler?.volume.linearRampTo).toHaveBeenCalledWith(
      -Infinity,
      0.05,
      9.9,
    );
    // Not until the fade is over, or it would click.
    vi.advanceTimersByTime(FADE_OUT * 1000);
    expect(sampler?.dispose).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(sampler?.dispose).toHaveBeenCalledTimes(1);
  });

  it("does nothing more when called again, or before any play", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    piano.stop();
    piano.play(events);
    piano.stop();
    piano.stop();
    vi.runAllTimers();

    const [sampler] = tone.samplers;
    expect(sampler?.volume.linearRampTo).toHaveBeenCalledTimes(1);
    expect(sampler?.dispose).toHaveBeenCalledTimes(1);
  });

  it("leaves the next play a sampler of its own", async () => {
    const { loadPiano } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events);
    piano.stop();
    piano.play(events);
    vi.runAllTimers();

    expect(tone.samplers).toHaveLength(2);
    const [stopped, playing] = tone.samplers;
    expect(stopped?.dispose).toHaveBeenCalledTimes(1);
    expect(playing?.dispose).not.toHaveBeenCalled();
    expect(playing?.volume.linearRampTo).not.toHaveBeenCalled();
    expect(playing?.triggerAttackRelease).toHaveBeenCalledTimes(2);
  });
});

describe("stopPiano", () => {
  it("doesn't load the piano, or fail, before it has loaded", async () => {
    const { stopPiano } = await pianoModule();
    expect(() => stopPiano()).not.toThrow();
    expect(tone.start).not.toHaveBeenCalled();
    expect(tone.buffers).toHaveLength(0);
  });

  it("stops the loaded piano", async () => {
    const { loadPiano, stopPiano } = await pianoModule();
    const piano = await loadPiano();
    piano.play(events);
    stopPiano();
    vi.runAllTimers();

    const [sampler] = tone.samplers;
    expect(sampler?.volume.linearRampTo).toHaveBeenCalledTimes(1);
    expect(sampler?.dispose).toHaveBeenCalledTimes(1);
  });
});
