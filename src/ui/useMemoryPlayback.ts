import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { canPlayMemory, type MemoryQuiz } from "../core/memoryQuiz";
import { memoryPlayback, type MemoryCue } from "../core/memorySchedule";
import { audioModule } from "./audioModule";

export function useMemoryPlayback(
  setQuiz: Dispatch<SetStateAction<MemoryQuiz>>,
) {
  const [cue, setCue] = useState<MemoryCue | null>(null);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function clear() {
    active.current?.abort();
    setCue(null);
    setError("");
  }

  async function play(state: MemoryQuiz, compare = false) {
    if (!canPlayMemory(state) || (compare && state.chosen === null)) return;
    clear();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setQuiz({ ...state, busy: true });

    // Cancellation also invalidates a pending import, sample load or Draw
    // callback. Only a complete pair spends the One listen allowance.
    function finish(message = "") {
      if (signal.aborted) return;
      controller.abort();
      setCue(null);
      setError(message);
      setQuiz((current) =>
        current.question === state.question
          ? { ...current, busy: false, heard: current.heard || !message }
          : current,
      );
    }
    const interrupted = () => finish("Playback interrupted. Try again.");
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) interrupted();
      },
      { signal },
    );
    window.addEventListener("pagehide", interrupted, { signal });
    try {
      const audio = await audioModule();
      if (signal.aborted) return;
      const { piano, clock } = await audio.loadMonitoredPiano();
      if (signal.aborted) return;
      if (document.hidden || clock.state !== "running") return interrupted();
      const checkClock = () => {
        if (clock.state !== "running") interrupted();
      };
      clock.addEventListener("statechange", checkClock);
      signal.addEventListener("abort", () => {
        clock.removeEventListener("statechange", checkClock);
        piano.stop();
      });
      const { events, cues, end } = memoryPlayback(state.question, compare);
      const started = clock.currentTime;
      const complete = () => {
        if (
          document.hidden ||
          clock.state !== "running" ||
          clock.currentTime - started < end
        )
          interrupted();
        else finish();
      };
      piano.play(events, [
        ...cues.map((c) => ({
          time: c.time,
          run: () => {
            if (!signal.aborted) setCue(c);
          },
        })),
        { time: end, run: complete },
      ]);
      // A missed animation frame can discard the end cue. Check the audio
      // clock before unlocking answers even when the wall timer fires.
      const timer = window.setTimeout(complete, (end + 0.5) * 1000);
      signal.addEventListener("abort", () => window.clearTimeout(timer));
    } catch {
      finish(
        "Couldn't load the piano sounds. Check your connection and try again.",
      );
    }
  }
  return { play, clear, cue, error };
}
