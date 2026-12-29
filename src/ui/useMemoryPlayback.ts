import { useState, type Dispatch, type SetStateAction } from "react";
import { canPlayMemory, type MemoryQuiz } from "../core/memoryQuiz";
import {
  memoryPlayback,
  memoryPitchPlayback,
  type MemoryRow,
  type MemoryCue,
} from "../core/memorySchedule";

import { usePianoSequence } from "./usePianoSequence";

export function useMemoryPlayback(
  setQuiz: Dispatch<SetStateAction<MemoryQuiz>>,
) {
  const [cue, setCue] = useState<MemoryCue | null>(null);
  const [error, setError] = useState("");
  const { playSequence, stopSequence } = usePianoSequence();
  function clear() {
    stopSequence();
    setCue(null);
    setError("");
  }

  async function play(
    state: MemoryQuiz,
    action: "replay" | "compare" | { slot: number; row: MemoryRow } = "replay",
  ) {
    if (!canPlayMemory(state) || (action !== "replay" && state.chosen === null))
      return;
    clear();
    setQuiz({ ...state, busy: true });
    const sequence =
      typeof action === "string"
        ? memoryPlayback(state.question, action === "compare")
        : memoryPitchPlayback(state.question, action);
    await playSequence<MemoryCue>(sequence, setCue, (message) => {
      setCue(null);
      setError(message);
      setQuiz((current) =>
        current.question === state.question
          ? { ...current, busy: false, heard: current.heard || !message }
          : current,
      );
    });
  }
  return { play, clear, cue, error };
}
