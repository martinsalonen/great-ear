import * as Tone from "tone";
import type { NoteEvent } from "../core/schedule";

/**
 * Every sample file in samples/piano/, as { "./samples/piano/Ds4.mp3": url }.
 * Vite finds them when it builds, and turns each into the URL of a
 * content-hashed file under /assets/.
 */
const files = import.meta.glob<string>("./samples/piano/*.mp3", {
  eager: true,
  query: "?url",
  import: "default",
});

/** "./samples/piano/Ds4.mp3" → "D#4": the file names spell sharps as "s". */
function sampleNote(path: string): string {
  const name = /([A-G]s?\d)\.mp3$/.exec(path)?.[1];
  if (!name) throw new Error(`unexpected sample file: ${path}`);
  return name.replace("s", "#");
}

/** The samples by note, for Tone.Sampler. */
export const SAMPLE_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [sampleNote(path), url]),
);

/**
 * A sampled piano: Tone.js plays the bundled Salamander samples and
 * repitches them for the notes in between.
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
    urls: SAMPLE_URLS,
    release: 0.4,
  }).toDestination();
  await Tone.loaded();

  return {
    play(events) {
      // A small lead time, so the first note isn't clipped while the
      // audio thread catches up.
      const start = Tone.now() + 0.05;
      for (const { midi, time, duration } of events) {
        // By MIDI number, so Tone never sees spellings like E#5 or Cb4.
        const note = Tone.Frequency(midi, "midi").toNote();
        sampler.triggerAttackRelease(note, duration, start + time);
      }
    },
  };
}
