import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  PROGRESSION_LEVELS,
  STEP_CHORDS,
  TO_MOVE_ON,
  finalProgressionStep,
  introductionAt,
  towardsMoveOn,
} from "../core/progressionProgress";
import {
  chosenOf,
  currentProgressionLevel,
  currentProgressionStep,
  currentSlot,
  enterChord,
  removeChord,
  fromSavedProgressions,
  nextProgressionQuestion,
  speedOf,
  startProgressionCourse,
  toSavedProgressions,
  type ProgressionQuizState,
} from "../core/progressionQuiz";
import {
  answerPlayback,
  comparePlayback,
  endOf,
  numeralPlayback,
  phrasesPlayback,
  questionPlayback,
  slotPlayback,
  type Playback,
} from "../core/progressionSchedule";
import {
  HOME,
  NUMERAL_INFO,
  chordName,
  keyLabel,
  numeralLabel,
  numeralName,
  type Numeral,
} from "../core/progressions";
import { latestCues } from "../audio/cues";
import type { Piano } from "../audio/piano";
import { audioModule } from "./audioModule";
import { ActionBar } from "./Exercise";
import { PlayIcon } from "./PlayIcon";
import {
  progressionShortcutFor,
  preventRepeatedActivation,
  keepButtonActivation,
} from "./shortcuts";
import { PROGRESSIONS_KEY, loadSaved, save } from "./storage";

import { PracticeTools } from "./IntervalGuide";
import { ProgressionPanel } from "./ProgressionPanel";
import { type Panel } from "./IntervalDialog";
import { LEVEL_LABELS, stepText } from "./progressionStep";
import { ProgressionCard } from "./ProgressionCard";
import "./ProgressionStudy.css";
type PianoStatus = "idle" | "loading" | "ready" | "error";

/** The slot rows: your answer, and after a wrong one the progression's. */
type Row = "mine" | "asked";
type Heard = "intro" | "question";

const DRILL_NEWS = ["", "a new key every question", "4 chords", "5 chords"];
/**
 * The chord-progressions exercise (#164, #167): a progression plays in a
 * major or minor key, starting on its home chord, and you name each chord
 * after it.
 */
export function ProgressionQuiz() {
  const [quiz, setQuiz] = useState<ProgressionQuizState>(
    () =>
      fromSavedProgressions(loadSaved(PROGRESSIONS_KEY)) ??
      startProgressionCourse(),
  );
  useEffect(() => save(toSavedProgressions(quiz), PROGRESSIONS_KEY), [quiz]);

  const [panel, setPanel] = useState<Panel | null>(null);
  const [explore, setExplore] = useState(false);
  // The final choice can promote the learner and change settings immediately.
  // Hold on to this question’s palette until the next round.
  const [gradedHand, setGradedHand] = useState<readonly Numeral[] | null>(null);
  const [heard, setHeard] = useState<Heard | null>(null);
  const canAnswer = heard === "question";
  const [status, setStatus] = useState<PianoStatus>("idle");
  const [busy, setBusy] = useState(false);
  // During Compare, follow the current chord in the row being played.
  const [sounding, setSounding] = useState<number | null>(null);
  const [soundRow, setSoundRow] = useState<Row>("mine");
  const [playingText, setPlayingText] = useState("");
  // A chord tapped among the answers, outlined there while it sounds.
  const [soundAnswer, setSoundAnswer] = useState<Numeral | null>(null);
  const piano = useRef<Piano | null>(null);
  const stopSound = useRef<(() => void) | null>(null);
  const endTimer = useRef<number | null>(null);
  // An older playback's cues can't outline a slot once a newer one starts.
  const latestOnly = useRef(latestCues());
  const playId = useRef(0);
  // Aborted when the page goes, so a slow first load can't play after it.
  const left = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    left.current = controller;
    return () => {
      controller.abort();
      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      stopSound.current?.();
    };
  }, []);

  /**
   * Plays a playback, outlining each chord's slot as it sounds and saying
   * what's heard where the playback names it. Only the question lets
   * the answers in. `tapped` is the answer it plays, if it plays one.
   */
  async function play(
    playback: Playback,
    {
      markHeard,
      row = markHeard === "question" ? "asked" : "mine",
      tapped,
    }: { markHeard?: Heard; row?: Row; tapped?: Numeral } = {},
  ) {
    const id = ++playId.current;
    setSoundRow(row);
    if (status !== "ready") setStatus("loading");
    setBusy(true);
    setSounding(null);
    setSoundAnswer(null);
    setPlayingText("");
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    const end = endOf(playback);
    // Before the wait for the piano below, in which the last playback's
    // cues could still run (#169).
    const cues = latestOnly.current.latest([
      ...playback.chords.map((chord) => ({
        time: chord.start,
        run: () => {
          if (chord.row) setSoundRow(chord.row);
          setSounding(chord.slot);
          setSoundAnswer(tapped ?? null);
          if (chord.label !== null) setPlayingText(chord.label);
        },
      })),
      {
        time: end,
        run: () => {
          setSounding(null);
          setSoundAnswer(null);
          setPlayingText("");
        },
      },
    ]);
    try {
      // Once loaded, start playback in the same update as Next. Awaiting
      // again would briefly show the longer pre-question prompt.
      if (!piano.current) {
        const { loadPiano } = await audioModule();
        const loaded = await loadPiano();
        if (left.current.signal.aborted || id !== playId.current) return;
        piano.current = loaded;
      }
      stopSound.current = piano.current.play(playback.events, cues).stop;
      setStatus("ready");
      // A failed introduction must still be waiting on the next Play.
      if (markHeard) setHeard(markHeard);

      if (endTimer.current !== null) window.clearTimeout(endTimer.current);
      endTimer.current = window.setTimeout(() => setBusy(false), end * 1000);
    } catch {
      if (left.current.signal.aborted || id !== playId.current) return;
      setStatus("error");
      setBusy(false);
    }
  }

  const { question, settings, lastResult, entered } = quiz;

  /** Audition a card before the question or after grading. */
  function hearNumeral(numeral: Numeral) {
    void play(numeralPlayback(question, numeral), { tapped: numeral });
  }

  const level = currentProgressionLevel(quiz);
  const step = currentProgressionStep(quiz);

  // Screen readers can pronounce IV and iv alike during the introduction.
  const playingNumeral =
    level === "borrowed"
      ? chosenOf(settings).find((n) => numeralLabel(n) === playingText)
      : undefined;
  const home = HOME[question.mode];

  const current = currentSlot(quiz);
  const chosen = lastResult && gradedHand ? gradedHand : chosenOf(settings);
  const graded = !!lastResult;
  const handVisible = !graded || explore;
  // Compare is available only on a miss.
  const missed = !!lastResult && !lastResult.correct.every(Boolean);
  const lit = (row: Row, slot: number) =>
    sounding === slot && (row === soundRow || !graded) ? "sounding" : null;

  function playQuestion() {
    const waiting = quiz.introduced;
    if (waiting !== null && quiz.progressive && heard === null && !lastResult) {
      introduce(quiz, waiting);
      return;
    }
    // After an answer, said apart from "Your answer", in its own row.
    void play(
      questionPlayback(
        question,
        lastResult ? "The progression" : undefined,
        // After an answer, at the speed it was heard at.
        lastResult?.speed ?? speedOf(quiz),
      ),
      { markHeard: "question" },
    );
  }

  /** A step's introduction: its phrases, each chord named. */
  function introduce(state: ProgressionQuizState, at: number) {
    const intro = introductionAt(state.level, at);
    if (!intro) return;
    // Introductions slow, so each chord can be heard (#170).
    void play(phrasesPlayback(state.question, intro.phrases, "slow"), {
      markHeard: "intro",
    });
  }

  function toggleExplore() {
    // Don't keep playing a row we're about to hide.
    ++playId.current;
    latestOnly.current.latest([]);
    stopSound.current?.();
    if (endTimer.current !== null) window.clearTimeout(endTimer.current);
    if (status === "loading") setStatus("idle");
    setBusy(false);
    setPlayingText("");
    setSounding(null);
    setSoundAnswer(null);
    setExplore(!explore);
  }

  const tabbed = useRef(false);
  const hand = useRef<HTMLDivElement>(null);
  const original = useRef<HTMLButtonElement>(null);
  // Only restore keyboard focus when switching rows removes its target.
  const focusAfterSwap = useRef<"original" | number | null>(null);
  useLayoutEffect(() => {
    const target = focusAfterSwap.current;
    if (target === null) return;
    focusAfterSwap.current = null;
    tabbed.current = true;
    if (target === "original") original.current?.focus();
    else hand.current?.querySelectorAll("button")[target]?.focus();
  }, [graded, explore]);

  function remove(index: number | undefined, keyboard: boolean) {
    if (index === undefined) return;
    const numeral = entered[index];
    if (keyboard && numeral) {
      tabbed.current = true;
      const buttons = hand.current?.querySelectorAll("button");
      buttons?.[chosen.indexOf(numeral)]?.focus();
    }
    setQuiz(removeChord(quiz, index));
  }

  function enter(numeral: Numeral, keyboard = false) {
    if (status === "loading") return;
    if (!canAnswer || graded) {
      if (graded && !explore) {
        if (keyboard) focusAfterSwap.current = chosen.indexOf(numeral);
        setExplore(true);
      }
      hearNumeral(numeral);
      return;
    }
    const state = enterChord(quiz, numeral);
    if (state.lastResult) {
      setGradedHand(chosen);
      // A focused card disappears on grading. Don't let Enter skip feedback.
      if (keyboard) focusAfterSwap.current = "original";
    }
    setQuiz(state);
  }
  /** After a wrong answer: the progression as you answered it (#168). */
  function hearAnswer() {
    if (!lastResult) return;
    setExplore(false);
    const playback = level === "borrowed" ? comparePlayback : answerPlayback;
    void play(playback(question, lastResult.chosen, lastResult.speed));
  }

  function next() {
    const state = nextProgressionQuestion(quiz);
    setExplore(false);
    setQuiz(state);
    setHeard(null);
    if (state.introduced !== null && state.progressive) {
      introduce(state, state.introduced);
      return;
    }
    void play(questionPlayback(state.question, undefined, speedOf(state)), {
      markHeard: "question",
    });
  }

  function update(state: ProgressionQuizState) {
    if (state.question !== quiz.question) {
      setHeard(null);
      setExplore(false);
    }
    setQuiz(state);
  }

  // Keyboard shortcuts, with the same rules as the buttons.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Tab") tabbed.current = true;
    if (panel || event.defaultPrevented) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest(".settings, input, select, textarea")) return;
    if (preventRepeatedActivation(event)) return;
    const shortcut = progressionShortcutFor(event);
    if (!shortcut) return;
    if (
      shortcut.kind === "next" &&
      keepButtonActivation(target, tabbed.current)
    ) {
      return;
    }
    switch (shortcut.kind) {
      case "answer": {
        const numeral = chosen[shortcut.index];
        if (numeral === undefined) return;
        enter(
          numeral,
          tabbed.current && !!target?.closest(".pg-lower, .pg-stage, .pg-hint"),
        );
        break;
      }
      case "back": {
        if (lastResult) return;
        const index = quiz.named.at(-1);
        if (index === undefined) return;
        remove(index, tabbed.current && !!target?.closest(".pg-row, .pg-hint"));
        break;
      }
      case "play":
        playQuestion();
        break;
      case "next":
        if (lastResult) next();
        break;
      case "compare":
        if (!lastResult || lastResult.correct.every(Boolean)) return;
        if (explore && tabbed.current && target?.closest(".pg-hand")) {
          focusAfterSwap.current = "original";
        }
        hearAnswer();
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

  const keyName = keyLabel(question.mode, question.tonic);
  const name = (n: Numeral) => chordName(question.mode, question.tonic, n);
  const asked = question.chords;
  const allRight = lastResult?.correct.every(Boolean) ?? false;
  // The result in one line (#168): your progression beside the real one,
  // which the two rows show chord by chord.
  const numerals = asked.map(numeralLabel).join(" – ");
  const chords = `${keyName} (${asked.map(name).join(", ")})`;
  const yoursText = lastResult
    ? [home, ...lastResult.chosen].map(numeralLabel).join(" – ")
    : "";
  // After grading, announce a course change alongside the result.
  const introduction =
    level && quiz.introduced !== null
      ? introductionAt(level, quiz.introduced)
      : undefined;
  const news =
    level && step
      ? [
          quiz.enteredLevel &&
            `Level ${PROGRESSION_LEVELS.indexOf(quiz.enteredLevel) + 1} of ${PROGRESSION_LEVELS.length}: ${LEVEL_LABELS[quiz.enteredLevel]}`,
          introduction
            ? level === "borrowed"
              ? introduction.text
              : `New: ${introduction.text}`
            : null,
          quiz.reached === null
            ? null
            : quiz.reached === "complete"
              ? quiz.courseNext
                ? `Level up! ${LEVEL_LABELS[level]} complete. Next: ${LEVEL_LABELS[quiz.courseNext]}.`
                : `${LEVEL_LABELS[level]} complete!`
              : `New: ${DRILL_NEWS[quiz.reached] ?? ""}`,
        ]
      : [];

  // With a result, a new chord is only named: its introduction comes next.
  const resultNews =
    level && quiz.introduced !== null
      ? (STEP_CHORDS[level][quiz.introduced - 1] ?? []).map((numeral) =>
          level === "borrowed" && numeral === "vi"
            ? "vi returns"
            : `New: ${numeralLabel(numeral)}`,
        )
      : news;

  const example = !!introduction && heard === null && !graded;
  const action = graded
    ? "Next progression"
    : canAnswer
      ? "Replay"
      : example
        ? "Play example"
        : "Play progression";
  const result = lastResult
    ? allRight
      ? `Correct: ${numerals} in ${chords}.`
      : `Not quite: you named ${yoursText}; it was ${numerals} in ${chords}.`
    : "";
  const announcement = (lastResult ? resultNews : news)
    .filter(Boolean)
    .join(" ");
  const picks = lastResult ? [home, ...lastResult.chosen] : [];
  const prompt = lastResult
    ? allRight
      ? "All correct!"
      : `${lastResult.correct.filter(Boolean).length} of ${asked.length - 1} right`
    : canAnswer
      ? `Choose chord ${current + 2} of ${asked.length}.`
      : `Listen for the ${["", "", "two", "three", "four", "five"][asked.length - 1]} chords after ${name(home)}.`;
  const showExampleReplay = !!introduction && heard === "intro" && !graded;
  const isIntro = heard === "intro" && busy && !soundAnswer;
  const statusText =
    status === "loading"
      ? "Loading piano…"
      : isIntro
        ? "Follow the highlighted card."
        : graded || !canAnswer
          ? "Tap a card to hear it."
          : "Tap to place a card.";

  function row(which: Row) {
    const mine = which === "mine";
    return (
      <ol
        className={mine && graded ? "pg-row pg-picks" : "pg-row pg-fan"}
        data-count={asked.length}
        aria-label={mine ? "Your answer" : "The progression"}
      >
        {asked.map((actual, i) => {
          const n =
            !mine || i === 0 ? actual : lastResult ? picks[i] : entered[i - 1];
          const hit = i === 0 || lastResult?.correct[i - 1];
          const mark = mine && graded;
          const placing = !graded && i > 0;
          const spoken = n ? numeralName(n) : "not named yet";
          const card = (
            <ProgressionCard
              numeral={n ?? undefined}
              name={n ? name(n) : undefined}
              face={!n ? "back" : mark ? "light" : "dark"}
            />
          );
          const label = !mine
            ? `Chord ${i + 1} of the progression: ${spoken}. Play it`
            : i === 0
              ? `Chord 1: ${spoken}, given. Play`
              : placing
                ? `Remove chord ${i + 1}, ${spoken}`
                : hit
                  ? `Chord ${i + 1}: ${spoken}, right. Play it`
                  : `Chord ${i + 1}: you chose ${spoken}; it was ${numeralName(actual)}. Play your chord`;
          const classes = [
            "pg-card",
            lit(which, i),
            graded &&
              i > 0 &&
              (mine ? (hit ? "right" : "picked") : !hit && "right"),
          ]
            .filter(Boolean)
            .join(" ");
          const distance = i - (asked.length - 1) / 2;
          return (
            <li
              key={i}
              data-numeral={n ? numeralLabel(n) : ""}
              style={
                mine && graded
                  ? undefined
                  : {
                      transform: `translateY(${Math.pow(distance / ((asked.length - 1) / 2), 2) * 7}%) rotate(${(distance * 10) / (asked.length - 1)}deg)`,
                    }
              }
            >
              {n ? (
                <button
                  className={classes}
                  aria-label={label}
                  aria-keyshortcuts={
                    placing && quiz.named.at(-1) === i - 1
                      ? "Backspace"
                      : undefined
                  }
                  onClick={(event) => {
                    if (placing) remove(i - 1, event.detail === 0);
                    else
                      void play(
                        slotPlayback(
                          question,
                          i,
                          mine ? lastResult?.chosen : undefined,
                        ),
                        { row: which },
                      );
                  }}
                >
                  {card}
                  {placing ? (
                    <span className="pg-remove" aria-hidden="true">
                      ×
                    </span>
                  ) : (
                    <PlayIcon />
                  )}
                  {mark && (
                    <span
                      className={i === 0 ? "pg-given" : "mark"}
                      aria-hidden="true"
                    >
                      {i === 0 ? (
                        "Given"
                      ) : (
                        <>
                          {hit ? "✓" : "×"}
                          <span>{hit ? " Correct" : " Missed"}</span>
                        </>
                      )}
                    </span>
                  )}
                </button>
              ) : (
                <span
                  className={classes}
                  role="img"
                  aria-label={`Chord ${i + 1}: not named yet`}
                  data-current={canAnswer && current === i - 1}
                >
                  {card}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    );
  }
  return (
    <section
      className="pg-study"
      aria-labelledby="progressions-heading"
      data-level={level}
    >
      <PracticeTools open={setPanel} />
      <div className="pg-board" data-count={chosen.length} data-graded={graded}>
        <header>
          <div className="pg-meta">
            <span>
              {keyName} ·{" "}
              {level === "borrowed"
                ? "Borrowed"
                : level && step && step.step < finalProgressionStep(level)
                  ? `Step ${step.step}`
                  : `${chosen.length} chords`}
            </span>
            <button
              className="pg-link"
              onClick={() => setPanel("course")}
              aria-haspopup="dialog"
              aria-label={
                "Your course, " +
                (level && step ? stepText(level, step) : "Free practice")
              }
            >
              {level && step ? (
                <>
                  <svg
                    className="pg-ring"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <circle
                      cx="12"
                      cy="12"
                      r="10"
                      pathLength="100"
                      strokeDasharray={
                        100 * towardsMoveOn(level, step) + " 100"
                      }
                    />
                  </svg>
                  {step.step >= finalProgressionStep(level)
                    ? "Complete"
                    : step.points + " / " + TO_MOVE_ON}
                </>
              ) : (
                "Free practice"
              )}
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
              >
                <path
                  d="m3 6 5 5 5-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </button>
          </div>
          <h2 id="progressions-heading">Chord progressions</h2>
          <div className="pg-result">
            <div className="pg-prompt">
              {graded && (
                <span
                  aria-hidden="true"
                  className={allRight ? "right" : "picked"}
                >
                  {allRight ? "✓" : "×"}
                </span>
              )}
              {prompt}
            </div>
            <p role="status" className="visually-hidden">
              {result}
              {graded && announcement ? " " + announcement : ""}
            </p>
          </div>
          {announcement && (!canAnswer || graded) && (
            <div className="announcement" aria-hidden={graded} role="status">
              {announcement}
            </div>
          )}
        </header>
        <div className="pg-stage">
          {graded && <span className="pg-caption">What you heard</span>}
          {row(graded ? "asked" : "mine")}
        </div>
        <div className="pg-divider">
          <strong>
            {!graded ? "Your hand" : explore ? "Hear the cards" : "Your picks"}
          </strong>
          {graded ? (
            <button className="pg-link" onClick={toggleExplore}>
              {explore ? "Back to picks" : "Hear cards"}
            </button>
          ) : showExampleReplay ? (
            <button
              className="pg-link"
              onClick={() => introduce(quiz, quiz.introduced!)}
            >
              <PlayIcon />
              Hear example
            </button>
          ) : null}
        </div>
        <div className="pg-lower">
          {handVisible ? (
            <div
              ref={hand}
              className="pg-hand"
              role="group"
              aria-label="Answers"
              aria-description={statusText}
              data-count={chosen.length}
            >
              {chosen.map((n, i) => (
                <button
                  key={n}
                  className={
                    soundAnswer === n ||
                    (isIntro && playingText === numeralLabel(n))
                      ? "pg-card sounding"
                      : "pg-card"
                  }
                  aria-disabled={status === "loading"}
                  aria-label={numeralName(n)}
                  data-numeral={numeralLabel(n)}
                  aria-description={name(n)}
                  aria-keyshortcuts={String(i + 1)}
                  onClick={(event) => enter(n, event.detail === 0)}
                >
                  <ProgressionCard numeral={n} name={name(n)} face="light" />
                  <kbd aria-hidden="true">{i + 1}</kbd>
                </button>
              ))}
            </div>
          ) : (
            <>
              {row("mine")}
              <div className="pg-reviews">
                <button
                  className="pg-link"
                  onClick={playQuestion}
                  ref={original}
                  aria-label="Original"
                  aria-description={asked.map(name).join(", ")}
                  aria-keyshortcuts="A"
                >
                  <PlayIcon />
                  Original <b>{asked.map(name).join(" · ")}</b>
                </button>
                {missed && (
                  <button
                    className="pg-link"
                    onClick={hearAnswer}
                    aria-keyshortcuts="C"
                    aria-description={
                      level === "borrowed"
                        ? "Your picks first, then the original."
                        : picks.map(name).join(", ")
                    }
                    aria-label={
                      level === "borrowed" ? "Compare" : "Your answer"
                    }
                  >
                    <PlayIcon />
                    {level === "borrowed" ? "Compare" : "Your answer"}{" "}
                    <b>{picks.map(name).join(" · ")}</b>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        <div className="pg-hint">
          {status === "error" ? (
            <span role="alert">
              Couldn't load the piano sounds. Check your connection and try
              again.
            </span>
          ) : handVisible ? (
            <>
              {statusText}
              {!graded && quiz.named.length > 0 && (
                <button
                  className="pg-link"
                  onClick={(event) =>
                    remove(quiz.named.at(-1), event.detail === 0)
                  }
                  aria-keyshortcuts="Backspace"
                >
                  <span aria-hidden="true">↶</span> Undo
                </button>
              )}
            </>
          ) : missed && level === "borrowed" ? (
            <span className="pg-compare-hint">
              Your picks play first, then the original.
            </span>
          ) : null}
          <span role="status" className="now-playing visually-hidden">
            {playingText}
            {playingNumeral && ", " + NUMERAL_INFO[playingNumeral].spoken}
          </span>
          <span role="status" className="visually-hidden">
            {status === "loading"
              ? statusText
              : !busy && canAnswer && !graded
                ? prompt
                : ""}
          </span>
        </div>
        <ActionBar>
          <button
            className="filled pg-action"
            aria-label={action}
            aria-keyshortcuts={graded ? "Space Enter" : "A"}
            onClick={graded ? next : playQuestion}
          >
            {!graded && <PlayIcon />}
            {action}
            {graded && <span aria-hidden="true">→</span>}
          </button>
        </ActionBar>
      </div>
      <p className="sample-credit">
        Salamander Grand Piano · Alexander Holm ·{" "}
        <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>
      </p>
      {panel && (
        <ProgressionPanel
          panel={panel}
          current={quiz}
          apply={update}
          busy={busy}
          onClose={() => setPanel(null)}
        />
      )}
    </section>
  );
}
