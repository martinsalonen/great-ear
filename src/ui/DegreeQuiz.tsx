import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  CADENCE_WHEN,
  answerDegree,
  changeDegreeSettings,
  changeScale,
  degreeTotals,
  fromSavedDegrees,
  nextDegreeQuestion,
  resetDegreeTally,
  startDegreeQuiz,
  toSavedDegrees,
  toggleDegree,
  type CadenceWhen,
  type DegreeQuizState,
  type DegreeTally,
} from "../core/degreeQuiz";
import {
  comparisonPlayback,
  questionEvents,
  resolutionPlayback,
  rightAnswerPlayback,
  shownName,
  type Playback,
} from "../core/degreeSchedule";
import {
  DEGREE_INFO,
  DEGREE_SCALES,
  MIN_DEGREES,
  SCALE_DEGREES,
  STAT_DEGREES,
  degreeLabel,
  displayNote,
  keyName as nameKey,
  keyRange,
  midiOf,
  nearestPlace,
  placeNote,
  resolution,
  scaleLabel,
  statDegree,
  statLabel,
  type Degree,
  type DegreeScale,
} from "../core/degrees";
import { ROTATIONS, type Rotation } from "../core/quiz";
import type { NoteEvent } from "../core/schedule";
import { accuracy } from "../core/stats";
import type { Cue } from "../audio/piano";
import { audioModule } from "./audioModule";
import { Keyboard, type LitKey } from "./Keyboard";
import { askedDegree, degreeKey, degreeShortcutFor } from "./shortcuts";
import {
  DEGREES_KEY,
  loadPreference,
  loadSaved,
  save,
  savePreference,
} from "./storage";

/** Whether the settings were left open, on this device. */
const SETTINGS_OPEN = "degrees-settings-open";

type PianoStatus = "idle" | "loading" | "ready" | "error";

const CADENCE_LABELS: Record<CadenceWhen, string> = {
  every: "Before every question",
  "key-change": "Only in a new key",
};

const ROTATION_LABELS: Record<string, string> = {
  manual: "Never",
  1: "Every question",
  5: "Every 5 questions",
  10: "Every 10 questions",
  20: "Every 20 questions",
};

function parseRotation(value: string): Rotation | undefined {
  return ROTATIONS.find((rotation) => String(rotation) === value);
}

/** A note without its octave: "D" for "D5", "E♭" for "Eb4". */
function noteName(note: string): string {
  return displayNote(note.replace(/-?\d+$/, ""));
}

function tallyText({ answered, correct }: DegreeTally): string {
  if (!answered) return "–";
  return `${correct} of ${answered} (${accuracy(correct, answered)}%)`;
}

/** "Every question" in the summary line, shorter where it can be. */
function keySummary(rotation: Rotation): string {
  if (rotation === "manual") return "same key";
  return rotation === 1 ? "new key each question" : `new key every ${rotation}`;
}

/** The groups behind "More ▾": all but major and minor, chromatic first. */
const MORE_SCALES = DEGREE_SCALES.filter((s) => s !== "major" && s !== "minor");

/** The settings start open on a wide screen, folded on a phone. */
function wideScreen(): boolean {
  return window.matchMedia("(min-width: 40rem)").matches;
}

/**
 * A play triangle, drawn rather than typed: iPhones show the ▶ character as
 * a colourful emoji.
 */
function PlayIcon() {
  return (
    <svg
      className="play-icon"
      viewBox="0 0 10 12"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M0 0v12l10-6z" fill="currentColor" />
    </svg>
  );
}

/**
 * The scale-degree exercise (#153, #155): chords set a key, a note plays, and
 * you name its degree. After an answer the note settles on the tonic, and
 * the keyboard shows each step.
 */
export function DegreeQuiz() {
  const [quiz, setQuiz] = useState<DegreeQuizState>(
    () => fromSavedDegrees(loadSaved(DEGREES_KEY)) ?? startDegreeQuiz(),
  );
  useEffect(() => save(toSavedDegrees(quiz), DEGREES_KEY), [quiz]);
  const [confirmingReset, setConfirmingReset] = useState(false);
  // The answers wait until the question has been heard.
  const [heard, setHeard] = useState(false);
  const [status, setStatus] = useState<PianoStatus>("idle");
  // While anything sounds, the settings wait.
  const [busy, setBusy] = useState(false);
  // What the keyboard shows, and the line under it says.
  const [lit, setLit] = useState<LitKey[]>([]);
  const [playingText, setPlayingText] = useState("");
  // The degree whose path is sounding, outlined on its answer; only after
  // an answer, so it never gives one away.
  const [sounding, setSounding] = useState<Degree | null>(null);
  const endTimer = useRef<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(() => {
    const remembered = loadPreference(SETTINGS_OPEN);
    return typeof remembered === "boolean" ? remembered : wideScreen();
  });

  // Aborted when the page goes, so a slow first load can't play after it.
  const left = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    left.current = controller;
    return () => {
      controller.abort();
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      void audioModule().then(
        ({ stopPiano }) => stopPiano(),
        () => undefined,
      );
    };
  }, []);

  /** Plays the events, running the cues as their notes sound. */
  async function play(events: NoteEvent[], cues: Cue[] = []) {
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setLit([]);
    setPlayingText("");
    setSounding(null);
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    try {
      const { loadPiano } = await audioModule();
      const piano = await loadPiano();
      if (left.current.signal.aborted) return;
      piano.play(events, cues);
      setStatus("ready");
      setHeard(true);
      const end = Math.max(...events.map((e) => e.time + e.duration));
      // The settings wait until the sound is over. What's shown clears on
      // a cue of its own (playShown), on the audio clock like the rest.
      // Another play may have started while this one waited for the piano:
      // its timer goes, so only the latest one's end counts.
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      endTimer.current = window.setTimeout(() => setBusy(false), end * 1000);
    } catch {
      setStatus("error");
      setBusy(false);
    }
  }

  /**
   * Plays notes that the keyboard shows: each key lights up with its
   * degree's name as its note starts, and the last stays lit. `whose`
   * says which degree's path each note belongs to, outlined on its answer
   * while it plays; `say` gives the line under the keyboard for each note,
   * if it should change.
   */
  function playShown(
    { events, shown }: Playback,
    whose: (index: number) => Degree,
    say: (index: number) => string | null = () => null,
  ) {
    const cues = shown.map((note, index) => ({
      time: note.start,
      run: () => {
        setLit([{ midi: note.midi, label: shownName(note) }]);
        setSounding(whose(index));
        const text = say(index);
        if (text !== null) setPlayingText(text);
      },
    }));
    // When the last note has finished: no outline, and the line goes. The
    // last key stays lit, to show where the path ended.
    const end = Math.max(...events.map((e) => e.time + e.duration));
    cues.push({
      time: end,
      run: () => {
        setSounding(null);
        setPlayingText("");
      },
    });
    void play(events, cues);
  }

  const { question, settings, lastResult, tally, withCadence } = quiz;
  const { tonic, place } = question;
  const asked = place.degree;

  /**
   * Play, then Replay: the first time as the question comes (the chords
   * only in a new key, if that's set), and on a replay always with the
   * chords, so the key can be heard again whatever the setting.
   */
  function playQuestion() {
    void play(questionEvents(question, heard || withCadence));
  }

  /** The question's note alone, without the chords. */
  function playNote() {
    void play(questionEvents(question, false));
  }

  /**
   * After an answer: a degree's path to do, from where it's nearest the
   * note asked; for the degree asked, from the note itself.
   */
  function hear(degree: Degree) {
    const from =
      degree === asked
        ? place
        : nearestPlace(tonic, degree, midiOf(question.note));
    playShown(resolutionPlayback(tonic, from, settings.scale), () => degree);
  }

  /**
   * After a wrong answer: the path of the degree chosen, then of the note
   * heard, side by side, ending on the right answer.
   */
  function compare(chosen: Degree) {
    const playback = comparisonPlayback(question, chosen);
    playShown(
      playback,
      (index) => (index < playback.chosenSteps ? chosen : asked),
      (index) =>
        index === 0
          ? `You chose: ${degreeLabel(chosen)}`
          : index === playback.chosenSteps
            ? `You heard: ${degreeLabel(asked)}`
            : null,
    );
  }

  /**
   * A right answer replies with the note named, then its path to do if
   * that's on. A wrong one plays nothing by itself: Compare and Path to do
   * are there to hear it.
   */
  function answer(degree: Degree) {
    setQuiz(answerDegree(quiz, degree));
    if (degree === asked) {
      playShown(
        rightAnswerPlayback(tonic, place, settings.resolution, settings.scale),
        () => asked,
      );
    }
  }

  function next() {
    const state = nextDegreeQuestion(quiz);
    setQuiz(state);
    setHeard(false);
    void play(questionEvents(state.question, state.withCadence));
  }

  /** A new scale group brings a new question, with its chords. */
  function chooseScale(scale: DegreeScale) {
    const state = changeScale(quiz, scale);
    if (state === quiz) return;
    setHeard(false);
    setQuiz(state);
  }

  function toggle(degree: Degree) {
    const state = toggleDegree(quiz, degree);
    if (state.question !== quiz.question) setHeard(false);
    setQuiz(state);
  }

  // Keyboard shortcuts (shortcuts.ts), with the same rules as the buttons.
  const tabbed = useRef(false);
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".settings, input, select, textarea")) return;
    const shortcut = degreeShortcutFor(event);
    if (!shortcut) return;
    if (
      shortcut.kind === "next" &&
      tabbed.current &&
      target?.closest("button, a")
    ) {
      return;
    }
    switch (shortcut.kind) {
      case "degree": {
        const degree = askedDegree(shortcut.degree, settings.degrees);
        if (!heard || degree === null) return;
        if (lastResult) hear(degree);
        else answer(degree);
        break;
      }
      case "play":
        playQuestion();
        break;
      case "note":
        playNote();
        break;
      case "path":
        if (lastResult) hear(asked);
        break;
      case "next":
        if (lastResult) next();
        break;
      case "compare":
        if (!lastResult || lastResult.correct) return;
        compare(lastResult.chosen);
        break;
    }
    event.preventDefault();
  });
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => onKey(event);
    const pointerdown = () => {
      tabbed.current = false;
    };
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", pointerdown);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", pointerdown);
    };
  }, []);

  // Before an answer the keyboard shows the same keys whatever the key, so
  // where it starts can't give the key away; after it, the question's key.
  const low = keyRange(lastResult ? tonic : "C").low;
  // Once answered, every do gets a dot: where each path ends.
  const tonics = lastResult
    ? ([-1, 0, 1] as const).map((octave) =>
        midiOf(placeNote(tonic, { degree: 1, octave })),
      )
    : [];
  const keyName = nameKey(tonic, settings.scale);
  // The path in words, in the result that's announced once, so a screen
  // reader doesn't speak over the notes a second time.
  const path =
    asked === 1
      ? "Already home."
      : `Path to do: ${resolution(place, settings.scale)
          .map(({ degree }) => DEGREE_INFO[degree].syllable)
          .join(" → ")}.`;
  const total = degreeTotals(tally);
  const more = settings.scale !== "major" && settings.scale !== "minor";
  const askedRows = settings.degrees.map(statDegree);

  return (
    <section aria-labelledby="degrees-heading">
      <h2 id="degrees-heading">Scale degrees</h2>

      <details
        className="settings"
        open={settingsOpen}
        onToggle={(event) => {
          const open = event.currentTarget.open;
          setSettingsOpen(open);
          savePreference(SETTINGS_OPEN, open);
        }}
      >
        <summary>
          Settings{" "}
          <span className="settings-summary">
            {scaleLabel(settings.scale)}{" "}
            {settings.degrees.map((d) => DEGREE_INFO[d].number).join(" ")} ·{" "}
            {keySummary(settings.keyRotation)}
          </span>
        </summary>

        <fieldset className="segmented scale-control" disabled={busy}>
          <legend>Scale</legend>
          <div className="segments">
            {(["major", "minor"] as const).map((scale) => (
              <label key={scale}>
                <input
                  type="radio"
                  name="degree-scale"
                  value={scale}
                  checked={settings.scale === scale}
                  onChange={() => chooseScale(scale)}
                />
                {scaleLabel(scale)}
              </label>
            ))}
            <label className={more ? "segment-menu chosen" : "segment-menu"}>
              <select
                aria-label="More scales"
                value={more ? settings.scale : ""}
                onChange={(event) => {
                  const chosen = MORE_SCALES.find(
                    (s) => s === event.target.value,
                  );
                  if (chosen) chooseScale(chosen);
                }}
              >
                <option value="" disabled hidden>
                  More
                </option>
                {MORE_SCALES.map((scale) => (
                  <option key={scale} value={scale}>
                    {scaleLabel(scale)}
                  </option>
                ))}
              </select>
              <span className="segment-arrow" aria-hidden="true">
                ▾
              </span>
            </label>
          </div>
          <p className="segmented-hint">
            The chords set home; the scale gives the notes you can be asked.
          </p>
          <div className="interval-chips" role="group" aria-label="Practise">
            <span className="chips-label" aria-hidden="true">
              Practise
            </span>
            {SCALE_DEGREES[settings.scale].map((degree) => {
              const checked = settings.degrees.includes(degree);
              return (
                <label key={degree} className="chip">
                  <input
                    type="checkbox"
                    aria-label={degreeLabel(degree)}
                    checked={checked}
                    disabled={checked && settings.degrees.length <= MIN_DEGREES}
                    onChange={() => toggle(degree)}
                  />
                  {degreeLabel(degree)}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="settings-row">
          <fieldset className="key-picker" disabled={busy}>
            <legend>Key</legend>
            <label>
              Chords
              <select
                value={settings.cadence}
                onChange={(event) => {
                  const cadence = CADENCE_WHEN.find(
                    (c) => c === event.target.value,
                  );
                  if (cadence) {
                    setQuiz(changeDegreeSettings(quiz, { cadence }));
                  }
                }}
              >
                {CADENCE_WHEN.map((when) => (
                  <option key={when} value={when}>
                    {CADENCE_LABELS[when]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Key changes
              <select
                value={String(settings.keyRotation)}
                onChange={(event) => {
                  const keyRotation = parseRotation(event.target.value);
                  if (keyRotation !== undefined) {
                    setQuiz(changeDegreeSettings(quiz, { keyRotation }));
                  }
                }}
              >
                {ROTATIONS.map((r) => (
                  <option key={r} value={String(r)}>
                    {ROTATION_LABELS[String(r)]}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>

          <fieldset className="key-picker" disabled={busy}>
            <legend>After answering</legend>
            <label className="check">
              <input
                type="checkbox"
                checked={settings.resolution}
                onChange={(event) =>
                  setQuiz(
                    changeDegreeSettings(quiz, {
                      resolution: event.target.checked,
                    }),
                  )
                }
              />
              Play the path to do after a right answer
            </label>
          </fieldset>
        </div>
      </details>

      <p>
        The chords set up a home note called do. Listen to the single note, then
        choose its place in the scale.
      </p>

      <div className="controls">
        <button
          type="button"
          className={heard ? "tonal" : "filled"}
          onClick={playQuestion}
          data-key="A"
          aria-keyshortcuts="A"
        >
          {heard ? "Replay question" : "Play question"}
        </button>
        <button
          type="button"
          className="tonal"
          onClick={playNote}
          data-key="N"
          aria-keyshortcuts="N"
        >
          Hear the note
        </button>
        {lastResult && (
          <button
            type="button"
            className="tonal"
            onClick={() => hear(asked)}
            data-key="P"
            aria-keyshortcuts="P"
          >
            Path to do
          </button>
        )}
        {lastResult && !lastResult.correct && (
          <button
            type="button"
            className="tonal"
            onClick={() => compare(lastResult.chosen)}
            data-key="C"
            aria-keyshortcuts="C"
          >
            Compare
          </button>
        )}
        {lastResult && (
          <button
            type="button"
            className="filled"
            onClick={next}
            data-key="Space"
            aria-keyshortcuts="Space Enter"
          >
            Next question
          </button>
        )}
      </div>

      {status === "loading" && <p role="status">Loading piano…</p>}
      {status === "error" && (
        <p role="alert">
          Couldn't load the piano sounds. Check your connection and try again.
        </p>
      )}

      <div className="answers" role="group" aria-label="Answers">
        {settings.degrees.map((degree) => {
          const mark = !lastResult
            ? null
            : degree === asked
              ? "✓"
              : degree === lastResult.chosen
                ? "✗"
                : null;
          const className = [
            "answer",
            mark === "✓" ? "right" : mark === "✗" ? "picked" : null,
            lastResult && sounding === degree ? "sounding" : null,
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={degree}
              type="button"
              className={className}
              onClick={() => (lastResult ? hear(degree) : answer(degree))}
              disabled={!heard}
              aria-pressed={lastResult?.chosen === degree}
              aria-keyshortcuts={degreeKey(degree)}
            >
              <span
                className={
                  lastResult ? "answer-label" : "answer-label before-answer"
                }
                data-key={degreeKey(degree)}
              >
                {lastResult && <PlayIcon />}
                {degreeLabel(degree)}
              </span>
              {mark && (
                <span className="mark" aria-hidden="true">
                  {" "}
                  {mark}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {lastResult && (
        <p role="status" className={lastResult.correct ? "correct" : "wrong"}>
          {lastResult.correct
            ? `Correct: ${degreeLabel(asked)} (${noteName(question.note)} in ${keyName}). ${path}`
            : `Not quite: it was ${degreeLabel(asked)} (${noteName(question.note)} in ${keyName}). You chose ${degreeLabel(lastResult.chosen)}. ${path}`}
        </p>
      )}

      <Keyboard low={low} lit={lit} marked={tonics} />
      {/* Always there, so the page doesn't jump as sounds start and end. */}
      <p role="status" className="now-playing">
        {playingText}
      </p>
      {lastResult && (
        <p className="hint">
          Listen back, then sing the steps to do. Tap a degree to hear its path.
        </p>
      )}

      <h3>Your stats</h3>
      <p data-testid="totals">
        {total.answered} answered, {total.correct} correct (
        {accuracy(total.correct, total.answered)}%)
      </p>
      {total.answered > 0 && !confirmingReset && (
        <button
          type="button"
          className="reset"
          onClick={() => setConfirmingReset(true)}
        >
          Reset stats
        </button>
      )}
      {confirmingReset && (
        <div className="confirm" role="group" aria-label="Reset stats">
          <p>
            Reset your scale-degree stats on this device? This can't be undone.
          </p>
          <button
            type="button"
            className="filled"
            onClick={() => {
              setQuiz(resetDegreeTally(quiz));
              setConfirmingReset(false);
            }}
          >
            Reset
          </button>
          <button type="button" onClick={() => setConfirmingReset(false)}>
            Cancel
          </button>
        </div>
      )}
      <div className="stats">
        <table>
          <thead>
            <tr>
              <th scope="col">Degree</th>
              <th scope="col">Right</th>
            </tr>
          </thead>
          <tbody>
            {STAT_DEGREES.filter(
              (degree) => askedRows.includes(degree) || tally[degree].answered,
            ).map((degree) => (
              <tr key={degree}>
                <th scope="row">{statLabel(degree)}</th>
                <td>{tallyText(tally[degree])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
