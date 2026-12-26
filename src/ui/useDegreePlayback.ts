import { useState } from "react";
import type { Degree } from "../core/degrees";
import type { Playback, Shown } from "../core/degreeSchedule";
import { usePianoSequence } from "./usePianoSequence";

type Sound =
  | "question"
  | "review"
  | "note"
  | "single"
  | "intro"
  | "comparison"
  | "path"
  | "reply";
type Cue = { time: number; midi: number; route?: Degree };

export function useDegreePlayback() {
  const { playSequence, stopSequence } = usePianoSequence();
  const [sound, setSound] = useState<Sound | null>(null);
  const [cue, setCue] = useState<Cue | null>(null);
  const [error, setError] = useState("");
  const [heard, setHeard] = useState(false);
  const [loading, setLoading] = useState(false);

  function stop(reset = false) {
    stopSequence();
    setSound(null);
    setCue(null);
    setLoading(false);
    setError("");
    if (reset) setHeard(false);
  }

  function play(
    kind: Sound,
    plan: {
      events: Playback["events"];
      shown: readonly Pick<Shown, "start" | "midi">[];
    },
    route?: (index: number) => Degree,
  ) {
    setError("");
    setLoading(true);
    setSound(kind);
    setCue(null);
    if (kind === "question" || kind === "intro") setHeard(false);
    const { events, shown } = plan;
    const cues: Cue[] = shown.map(({ start, midi }, i) => ({
      time: start,
      midi,
      route: route?.(i),
    }));
    const end = Math.max(...events.map((e) => e.time + e.duration));
    void playSequence(
      { events, cues, end },
      setCue,
      (message) => {
        setSound(null);
        setLoading(false);
        setCue(null);
        setError(message);
        if (kind === "question" && !message) setHeard(true);
      },
      () => setLoading(false),
    );
  }
  return { sound, cue, error, heard, loading, play, stop };
}
