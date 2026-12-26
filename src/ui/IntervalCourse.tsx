import { flushSync } from "react-dom";
import { useRef, useState } from "react";
import {
  ALL_INTERVALS,
  SCALE_INFO,
  intervalLabel,
  type Scale,
  type Sound,
} from "../core/intervals";
import {
  changeRound,
  changeSound,
  changeScale,
  stepBy,
  currentProgress,
  setProgressive,
  type QuizState,
} from "../core/quiz";
import {
  courseRound,
  stepIntervals,
  progressFor,
  COURSE_GROUPS,
  NEWEST_ANSWERS,
  RIGHT_POINTS,
  TO_MOVE_UP,
  WRONG_POINTS,
  levelOf,
  nextLevel,
  previousLevel,
  drillsFor,
  nextDrill,
  drillOf,
  finalStep,
  lastStep,
  placeOf,
  newestToMoveUp,
  stepNewest,
  towardsMoveUp,
  type StepProgress,
  type Level,
  type Drill,
} from "../core/progress";
import { CourseBar, CourseNext } from "./course";
import { roundName, levelName } from "./intervalCourseText";
/** What comes after this drill, for `CourseNext`. */
function nextUp(draft: QuizState) {
  const { scale, sound: track } = draft;
  const progress = currentProgress(draft);
  const complete = progress.step >= finalStep(scale);
  const following = courseRound(
    draft.progress,
    scale,
    track,
    progress.step + 1,
  );
  const adds = stepNewest(following, scale);
  const end = following.step >= finalStep(scale);
  const level = end ? nextLevel(scale, track) : null;
  const next = drillsFor(track, progress.step)[
    nextDrill(progress, scale, track)
  ];
  return {
    round: !complete && next ? (roundName(next) ?? null) : null,
    step: end
      ? null
      : {
          number: following.step,
          adds: adds === null ? null : intervalLabel(adds),
        },
    level: level && {
      number: levelOf(level.scale, level.track)?.number ?? null,
      name: levelName(level),
    },
  };
}

/**
 * The group's ladder as a bar (`CourseBar`), from where its progress is.
 */
function LadderBar({
  sound,
  scale,
  progress,
}: {
  scale: Scale;
  sound: Sound;
  progress: StepProgress;
}) {
  return (
    <CourseBar
      steps={lastStep(scale)}
      step={progress.step}
      drills={drillsFor(sound, progress.step).length}
      drillsAt={(step) => drillsFor(sound, step).length}
      drill={drillOf(progress, scale, sound)}
      fill={towardsMoveUp(progress, scale)}
      complete={progress.step >= finalStep(scale)}
    />
  );
}

function roundLabel(drill: Drill) {
  if (drill.register === null) return "All octaves";
  if (drill.register === 2) return "Low";
  if (drill.register === 4) return "High";
  return drill.mode
    ? { ascending: "Ascending", descending: "Descending", both: "Both ways" }[
        drill.mode
      ]
    : "Middle";
}

function stepName(scale: Scale, progress: StepProgress) {
  if (progress.step >= finalStep(scale)) return "Complete";
  if (progress.step === 1) return "Fifth and octave";
  const focus = stepNewest(progress, scale);
  return focus ? intervalLabel(focus) : "Review";
}

function Route({
  scale,
  first,
  name,
  current,
  savedStep,
  selected,
  onPick,
}: {
  scale: Scale;
  first: number;
  name: (n: number) => string;
  current?: number;
  savedStep?: number;
  selected?: number;
  onPick: (step: number, pointer: boolean) => void;
}) {
  const count = Math.min(6, lastStep(scale) - first + 1);
  const steps = Array.from({ length: count }, (_, i) => first + i);
  const tail = steps
    .slice(1)
    .map((_, i) => "T" + (i + 2) * 60 + " 24")
    .join("");
  return (
    <div className="route">
      <svg
        className="flow"
        viewBox="0 0 360 48"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
      >
        <path d={"M0 24Q30 4 60 24" + tail} stroke="#88beb0" strokeWidth="5" />
        <path d={"M0 24Q30 44 60 24" + tail} stroke="#609d93" />
      </svg>
      {steps.map((n) => (
        <button
          type="button"
          key={n}
          aria-label={SCALE_INFO[scale].label + " step " + n + ", " + name(n)}
          aria-pressed={selected === n}
          aria-description={
            savedStep === n
              ? "Saved step"
              : savedStep && n < savedStep
                ? "Earlier step"
                : undefined
          }
          aria-current={current === n ? "step" : undefined}
          onClick={(event) => onPick(n, event.detail > 0)}
        >
          <span>
            {n}
            {savedStep && n < savedStep && <i aria-hidden="true">✓</i>}
          </span>
        </button>
      ))}
    </div>
  );
}

// Rebuild every choice from the saved round. Browsing away and back must
// preserve points, the question on screen and progress on other scales.
export function IntervalCourse({
  quiz,
  resume,
  onApply,
}: {
  quiz: QuizState;
  resume?: Level;
  onApply: (state: QuizState) => void;
}) {
  const [base] = useState(() => {
    if (quiz.progressive) return quiz;
    const source = resume
      ? changeScale(changeSound(quiz, resume.track), resume.scale)
      : quiz;
    return setProgressive(source, true);
  });
  const [draft, setDraft] = useState(base);
  const card = useRef<HTMLElement>(null);
  const { scale, sound } = draft;
  const progress = currentProgress(draft);
  const { step, points } = progress;
  const round = drillOf(progress, scale, sound);
  const rounds = drillsFor(sound, step);
  const saved = progressFor(base.progress, scale, sound);
  const same = placeOf(saved, scale, sound) === placeOf(progress, scale, sound);
  const reset = !same && (saved.points > 0 || saved.newest > 0);
  const complete = step >= finalStep(scale);
  const scales = COURSE_GROUPS.includes(base.scale)
    ? COURSE_GROUPS
    : [...COURSE_GROUPS, base.scale];
  const group = SCALE_INFO[scale].label;
  function select(group: Scale, n: number, index?: number) {
    // A level entered with Step up can have a focus that isn't saved yet.
    // Always return to base for the saved step so browsing can't lose points.
    const source =
      group === scale &&
      n === step &&
      saved.step !== n &&
      progress.focus !== undefined
        ? draft
        : changeScale(base, group);
    const at = currentProgress(source);
    const chosen = index ?? (at.step === n ? drillOf(at, group, sound) : 0);
    setDraft(changeRound(source, n, chosen));
  }
  function move(by: 1 | -1) {
    const next = stepBy(draft, by);
    const at = currentProgress(next);
    if (next.scale !== scale) {
      // Moving beyond the final round may carry mastered intervals into a new level.

      setDraft({
        ...next,
        progress: {
          ...base.progress,
          [next.scale]: next.progress[next.scale],
        },
      });
    } else select(scale, at.step, drillOf(at, scale, sound));
  }
  const focus = stepNewest(progress, scale);
  return (
    <>
      <div className="scroll">
        {!quiz.progressive && (
          <p className="note resume">
            You’re in Free practice. Choosing a step returns you to the {sound}{" "}
            course.
          </p>
        )}
        <div className="map">
          {scales.map((group, i) => {
            const active = base.scale === group;
            const saved = progressFor(base.progress, group, sound);
            const current = active ? saved.step : undefined;
            const selected = scale === group ? step : undefined;
            function pick(n: number, pointer: boolean) {
              // Keep keyboard users on the node. A tap can bring the updated
              // card into view once its new height is known.
              if (!pointer) return select(group, n);
              flushSync(() => select(group, n));
              card.current?.focus({ preventScroll: true });
              card.current?.scrollIntoView({ block: "nearest" });
            }
            return (
              <section className="band" key={group}>
                <div className="align">
                  <h3>
                    {i < COURSE_GROUPS.length ? i + 1 + " · " : ""}
                    {SCALE_INFO[group].label}
                  </h3>
                  {(active || base.progress[group]?.[sound]) && (
                    <span className="here">
                      {active
                        ? quiz.progressive
                          ? "You are here"
                          : "You left off"
                        : "Saved"}{" "}
                      · {saved.step > lastStep(group) ? "Complete" : saved.step}
                    </span>
                  )}
                </div>
                {[1, 7]
                  .filter((first) => first <= lastStep(group))
                  .map((first) => (
                    <Route
                      key={first}
                      scale={group}
                      first={first}
                      name={(n) =>
                        stepName(
                          group,
                          selected === n
                            ? progress
                            : courseRound(base.progress, group, sound, n),
                        )
                      }
                      current={current}
                      savedStep={base.progress[group]?.[sound]?.step}
                      selected={selected}
                      onPick={pick}
                    />
                  ))}
              </section>
            );
          })}
        </div>
        <section
          className="viewstep"
          aria-label="Selected step"
          ref={card}
          tabIndex={-1}
        >
          <div className="align">
            <div aria-live="polite">
              <div className="kicker">
                {group} · {sound}
                {!complete && " · Step " + step}
              </div>
              <h3>
                {!complete && step > 1 && focus ? "Adds " : ""}
                {stepName(scale, progress)}
              </h3>
            </div>
            <div className="step-buttons">
              <button
                type="button"
                aria-label="Step down"
                disabled={
                  placeOf(progress, scale, sound) <= 1 &&
                  !previousLevel(scale, sound)
                }
                onClick={() => move(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Step up"
                disabled={complete && !nextLevel(scale, sound)}
                onClick={() => move(1)}
              >
                ›
              </button>
            </div>
          </div>
          <p className="note">
            Intervals:{" "}
            {stepIntervals(scale, step)
              .map((n) => ALL_INTERVALS.find((i) => i.name === n)?.short)
              .join(", ")}
          </p>
          {!complete && (
            <>
              <div className="align roundhead">
                <b>
                  Round {round + 1} of {rounds.length}
                </b>
                <span>
                  {points} / {TO_MOVE_UP} points
                </span>
              </div>
              <div className="rounds" role="group" aria-label="Rounds">
                {rounds.map((drill, i) => (
                  <button
                    type="button"
                    key={roundLabel(drill)}
                    aria-pressed={round === i}
                    onClick={() => select(scale, step, i)}
                  >
                    {roundLabel(drill)}
                  </button>
                ))}
              </div>
              <div className="bar" aria-hidden="true">
                {Array.from({ length: TO_MOVE_UP }, (_, i) => (
                  <i key={i} className={i < points ? "done" : undefined} />
                ))}
              </div>
              <p className="note compact">
                Each correct answer earns {RIGHT_POINTS} point. A mistake costs{" "}
                {WRONG_POINTS}.{" "}
                {focus && newestToMoveUp(progress, scale) > 0 && (
                  <>
                    Identify the {intervalLabel(focus).toLowerCase()}{" "}
                    {NEWEST_ANSWERS} times ({progress.newest} so far).
                  </>
                )}
              </p>
            </>
          )}
          <LadderBar scale={scale} sound={sound} progress={progress} />
          <CourseNext {...nextUp(draft)} />
        </section>
      </div>
      <div className="bottom">
        {reset && (
          <p className="note warning" role="status">
            Starting a new round resets your {group} round progress (
            {saved.points} of {TO_MOVE_UP} points).
          </p>
        )}
        <button
          type="button"
          className="primary"
          onClick={() => onApply(draft)}
        >
          {reset
            ? "Start new round"
            : complete
              ? "Practise " + group
              : (!quiz.progressive && same ? "Resume" : "Practise") +
                " step " +
                step}
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </>
  );
}
