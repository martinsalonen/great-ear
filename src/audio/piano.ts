import * as Tone from "tone";
import type { NoteEvent } from "../core/schedule";
import a4 from "./samples/piano/A4.mp3";
import c4 from "./samples/piano/C4.mp3";
import c5 from "./samples/piano/C5.mp3";
import ds4 from "./samples/piano/Ds4.mp3";
import fs4 from "./samples/piano/Fs4.mp3";

/**
 * A sampled piano: Tone.js plays the bundled Salamander samples and
 * repitches them for the notes in between. Vite turns each import above
 * into the URL of a content-hashed file under /assets/.
 */
export interface Piano {
  /** Plays the events, timed from now. */
  play(events: NoteEvent[]): void;
}

let loading: Promise<Piano> | null = null;

/**
 * Loads the samples once and returns the piano. Call it from a click
 * handler: browsers only allow sound after a user gesture (the autoplay
 * policy), and Tone.start() is what asks for it.
 */
export function loadPiano(): Promise<Piano> {
  loading ??= createPiano().catch((error: unknown) => {
    loading = null; // let the next click try again
    throw error;
  });
  return loading;
}

async function createPiano(): Promise<Piano> {
  await Tone.start();
  const sampler = new Tone.Sampler({
    urls: { C4: c4, "D#4": ds4, "F#4": fs4, A4: a4, C5: c5 },
    release: 0.4,
  }).toDestination();
  await Tone.loaded();

  return {
    play(events) {
      // A small lead time, so the first note isn't clipped while the
      // audio thread catches up.
      const start = Tone.now() + 0.05;
      for (const { note, time, duration } of events) {
        sampler.triggerAttackRelease(note, duration, start + time);
      }
    },
  };
}
