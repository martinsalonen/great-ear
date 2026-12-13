import type { Cue } from "./piano";

/**
 * Keeps an older playback's cues from running once a newer one has started
 * (#169). The piano cancels the last playback's cues itself, but a page
 * hands it the new playback only after waiting for it to load, and in that
 * wait an old cue can still run, such as lighting a key on a keyboard the page
 * has just cleared. `latest` wraps a new playback's cues, and from then on the cues
 * of every playback before it do nothing.
 */
export function latestCues(): { latest: (cues: readonly Cue[]) => Cue[] } {
  let playbacks = 0;
  return {
    latest(cues) {
      const playback = ++playbacks;
      return cues.map(({ time, run }) => ({
        time,
        run: () => {
          if (playbacks === playback) run();
        },
      }));
    },
  };
}
