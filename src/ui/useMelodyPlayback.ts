import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  melodyStarted,
  playbackEnded,
  requestPlayback,
  type MelodyQuizState,
} from "../core/melodyQuiz";
import type { MelodyPlayback } from "../core/melodySchedule";
import { audioModule } from "./audioModule";

export type MelodyRow = "mine" | "asked" | "piano";

interface Sound {
  row: MelodyRow;
  slot: number | null;
  label: string;
  midi?: number | undefined;
}

export function useMelodyPlayback(
  setQuiz: Dispatch<SetStateAction<MelodyQuizState>>,
) {
  const [sound, setSound] = useState<Sound | null>(null);
  const [error, setError] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      active.current?.abort();
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  function clear() {
    active.current?.abort();
    setSound(null);
    setError(false);
  }

  async function play(
    state: MelodyQuizState,
    playback: MelodyPlayback,
    row: MelodyRow = "asked",
  ) {
    const pending = requestPlayback(state);
    if (pending === state) return;
    // Answering during a replay can lead straight to Next. Invalidate the
    // old timer, cues and outstanding load before waiting for this piano.
    clear();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setQuiz(pending);
    setSound({ row, slot: null, label: "Loading piano…" });
    const { hearingAt, end } = playback;

    function finish() {
      if (signal.aborted) return;
      controller.abort();
      setSound(null);
      // The audio clock runs even in a hidden tab, where the browser can
      // skip Draw frames. Only a still-pending question needs its hearing.
      setQuiz((current) =>
        playbackEnded(hearingAt === null ? current : melodyStarted(current)),
      );
    }

    try {
      const { loadPiano } = await audioModule();
      if (signal.aborted) return;
      const piano = await loadPiano();
      if (signal.aborted) return;
      const cues = playback.cues.map(({ start, slot, label }) => ({
        time: start,
        run() {
          if (signal.aborted) return;
          if (start === hearingAt) setQuiz(melodyStarted);
          setSound({
            row,
            slot,
            // A scored question must never give away a pitch, even on replay.
            midi:
              label || state.lastResult
                ? playback.events.find((event) => event.time === start)?.midi
                : undefined,
            label: label
              ? `Example · ${label}`
              : row === "mine"
                ? "Your answer"
                : row === "piano"
                  ? ""
                  : "Melody",
          });
        },
      }));
      piano.play(playback.events, [...cues, { time: end, run: finish }]);
      setSound({ row, slot: null, label: hearingAt ? "Setting the key…" : "" });
      // Let the last audio cue unlock entry. Fall back if its frame expires.
      const timer = window.setTimeout(finish, (end + 0.5) * 1000);
      signal.addEventListener("abort", () => window.clearTimeout(timer), {
        once: true,
      });
    } catch {
      if (signal.aborted) return;
      controller.abort();
      setSound(null);
      setError(true);
      setQuiz(playbackEnded);
    }
  }

  return { play, clear, sound, error };
}
