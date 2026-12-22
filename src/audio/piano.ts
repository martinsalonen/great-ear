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
 * Something to do on screen at a moment of a playback, such as lighting up
 * a key as its note sounds. `time` is in seconds from the playback's start,
 * as the events' times are.
 */
export interface Cue {
  time: number;
  run: () => void;
}

/**
 * A sampled piano: Tone.js plays the bundled Salamander samples and
 * repitches them for the notes in between.
 */
export interface Piano {
  /**
   * Stops any earlier playback, then plays the events, timed from now. Each
   * cue runs on the screen's next frame once the audio reaches its time, so
   * what's shown keeps in step with what's heard. The returned stop only
   * silences this playback, even if another has since started.
   */
  play(
    events: NoteEvent[],
    cues?: readonly Cue[],
  ): {
    start: number;
    stop: () => void;
  };
  /** Fades out the note that's sounding and cancels the ones still to come. */
  stop(): void;
}

/** How long stop() takes to fade to silence, in seconds: no click. */
export const FADE_OUT = 0.05;

let loading: Promise<Piano> | null = null;
let loaded: Piano | null = null;

/**
 * Loads the samples once and returns the piano. Call it from a click
 * handler: browsers only allow sound after a user gesture (the autoplay
 * policy), and Tone.start() is what asks for it.
 */
export function loadPiano(): Promise<Piano> {
  loading ??= createPiano().then(
    (piano) => (loaded = piano),
    (error: unknown) => {
      loading = null; // let the next click try again
      throw error;
    },
  );
  return loading;
}

/**
 * Stops the piano if it has loaded. It never loads it: loading calls
 * Tone.start(), which browsers only allow during a click.
 */
export function stopPiano(): void {
  loaded?.stop();
}

async function createPiano(): Promise<Piano> {
  await Tone.start();
  // Downloaded and decoded once. Each playback gets its own sampler over
  // these buffers, so stop() can silence it by disposing it: notes that
  // Tone has already scheduled can't be taken back any other way.
  const buffers = new Tone.ToneAudioBuffers({ urls: SAMPLE_URLS });
  await Tone.loaded();
  const samples = Object.fromEntries(
    Object.keys(SAMPLE_URLS).map((note) => [note, buffers.get(note)]),
  );

  let current: Tone.Sampler | null = null;

  function stop() {
    // Cues of the playback being stopped mustn't run later.
    Tone.getDraw().cancel(0);
    const sampler = current;
    if (!sampler) return;
    current = null;
    // From the audio clock's present, not Tone.now(), which runs ahead.
    sampler.volume.linearRampTo(-Infinity, FADE_OUT, Tone.immediate());
    // Disposing disconnects the sampler, and with it every note it has
    // scheduled. Wait for the fade first, with some margin.
    setTimeout(() => sampler.dispose(), FADE_OUT * 2 * 1000);
  }

  return {
    play(events, cues = []) {
      stop();
      const sampler = new Tone.Sampler({
        urls: samples,
        release: 0.4,
      }).toDestination();
      current = sampler;
      // A small lead time, so the first note isn't clipped while the
      // audio thread catches up.
      const start = Tone.now() + 0.05;
      for (const { midi, time, duration, velocity } of events) {
        // By MIDI number, so Tone never sees spellings like E#5 or Cb4.
        const note = Tone.Frequency(midi, "midi").toNote();
        // The piano's default velocity unless the event sets one.
        if (velocity === undefined) {
          sampler.triggerAttackRelease(note, duration, start + time);
        } else {
          sampler.triggerAttackRelease(note, duration, start + time, velocity);
        }
      }
      // Tone.js's Draw runs each on the animation frame nearest its moment
      // on the audio clock, the clock the notes are scheduled on.
      const draw = Tone.getDraw();
      for (const { time, run } of cues) draw.schedule(run, start + time);
      return {
        start,
        stop: () => {
          if (current === sampler) stop();
        },
      };
    },
    stop,
  };
}

/** One listen needs to detect interruptions even after the samples have
 * loaded. Resume a previously suspended clock on the next Play gesture. */
export async function loadMonitoredPiano() {
  const clock = Tone.getContext().rawContext;
  if (loaded && clock.state !== "running") await Tone.start();
  return { piano: await loadPiano(), clock };
}
