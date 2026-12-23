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
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  function clear() {
    cancel.current?.();
    cancel.current = null;
    setCue(null);
    setError("");
  }

  async function play(state: MemoryQuiz, compare = false) {
    if (!canPlayMemory(state) || (compare && state.chosen === null)) return;
    clear();
    const controller = new AbortController();
    let stop: (() => void) | undefined;
    cancel.current = () => {
      controller.abort();
      stop?.();
    };
    const { signal } = controller;
    setQuiz({ ...state, busy: true });

    // Cancellation also invalidates a pending import, sample load or Draw
    // callback. Only a complete pair spends the One listen allowance.
    function finish(message = "") {
      if (signal.aborted) return;
      // The end cue starts the last note's release. Retire the callbacks
      // now, but leave that tail cancellable on step, navigation or play.
      controller.abort();
      if (message) {
        stop?.();
        cancel.current = null;
      }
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
      signal.addEventListener("abort", () =>
        clock.removeEventListener("statechange", checkClock),
      );
      const { events, cues, end } = memoryPlayback(state.question, compare);
      const complete = () => {
        if (document.hidden || clock.state !== "running") interrupted();
        else finish();
      };
      // If scheduling itself throws, silence any partially scheduled notes.
      stop = piano.stop;
      const playback = piano.play(events, [
        ...cues.map((c) => ({
          time: c.time,
          run: () => {
            if (!signal.aborted) setCue(c);
          },
        })),
        { time: end, run: complete },
      ]);
      stop = playback.stop;
      // Draw can miss a frame. A running audio clock can also lag behind
      // wall time, so wait for the scheduled end while it makes progress.
      let lastTime = clock.currentTime;
      const checkEnd = () => {
        if (signal.aborted) return;
        const now = clock.currentTime;
        const remaining = playback.start + end - now;
        if (remaining <= 0) return complete();
        if (document.hidden || clock.state !== "running" || now <= lastTime)
          return interrupted();
        lastTime = now;
        timer = window.setTimeout(checkEnd, (remaining + 0.25) * 1000);
      };
      let timer = window.setTimeout(checkEnd, (end + 0.5) * 1000);
      signal.addEventListener("abort", () => window.clearTimeout(timer));
    } catch {
      finish(
        "Couldn't load the piano sounds. Check your connection and try again.",
      );
    }
  }
  return { play, clear, cue, error };
}
