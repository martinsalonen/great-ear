import { useState, type Dispatch, type SetStateAction } from "react";
import { canPlayMemory, type MemoryQuiz } from "../core/memoryQuiz";
import { memoryPlayback, type MemoryCue } from "../core/memorySchedule";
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

  async function play(state: MemoryQuiz, compare = false) {
    if (!canPlayMemory(state) || (compare && state.chosen === null)) return;
    clear();
    setQuiz({ ...state, busy: true });
    await playSequence(
      memoryPlayback(state.question, compare),
      setCue,
      (message) => {
        setCue(null);
        setError(message);
        setQuiz((current) =>
          current.question === state.question
            ? { ...current, busy: false, heard: current.heard || !message }
            : current,
        );
      },
    );
  }
  return { play, clear, cue, error };
}
