/**
 * The audio module, with Tone.js, is a separate file that isn't part of the
 * first page load. The app fetches it in the background as soon as it
 * starts, whichever page it opens on, so that by the first Play it's
 * already there. Then the click reaches Tone.start() without waiting on the
 * network, which Safari on iPhone needs before it allows sound.
 */
export function audioModule() {
  return import("../audio/piano");
}

/** Starts fetching the audio module; errors show up on the first Play. */
export function prefetchAudio(): void {
  void audioModule().catch(() => {
    // Fetched again on the first click, which reports any error.
  });
}
