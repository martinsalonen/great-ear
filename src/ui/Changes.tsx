import { useEffect, useState } from "react";
import { LAST_EARLY_RELEASE } from "../core/changelog";
import { fetchJson, loadRunningVersion, parseBuildInfo } from "./buildInfo";
import {
  KIND_LABELS,
  changeGroups,
  parseChanges,
  type Changes as ChangeList,
} from "./changes";
import { loadPreference, savePreference } from "./storage";

/**
 * "What's new": every release's changes, newest first, from the titles of
 * the PRs merged into main. New features and fixes by default; everything
 * with "Show all changes", which is remembered.
 */
export function Changes() {
  // undefined while loading, null if the build has no list (dev, tests).
  const [changes, setChanges] = useState<ChangeList | null | undefined>();
  const [running, setRunning] = useState<string | undefined>();
  // When the running image was built, as the footer shows it.
  const [built, setBuilt] = useState<string | undefined>();
  const [all, setAll] = useState(() => loadPreference("changes-all") === true);

  useEffect(() => {
    let current = true;
    void Promise.all([
      fetchJson("/metrics.json"),
      loadRunningVersion(),
      fetchJson("/version.json"),
    ]).then(([metrics, version, buildFile]) => {
      if (!current) return;
      const changes =
        typeof metrics === "object" && metrics !== null
          ? (metrics as Record<string, unknown>)["changes"]
          : undefined;
      setChanges(parseChanges(changes));
      setRunning(version);
      setBuilt(parseBuildInfo(buildFile, undefined).built);
    });
    return () => {
      current = false;
    };
  }, []);

  return (
    <section aria-labelledby="changes-heading" className="prose">
      <h2 id="changes-heading">What's new</h2>
      {changes === undefined && <p>Loading the changes…</p>}
      {changes === null && (
        <p>
          The list of changes is worked out each time the live site is built, so
          it doesn't show here.
        </p>
      )}
      {changes && (
        <>
          <label className="switch">
            <input
              type="checkbox"
              checked={all}
              onChange={(event) => {
                setAll(event.target.checked);
                savePreference("changes-all", event.target.checked);
              }}
            />
            Show all changes, including docs and work behind the scenes
          </label>
          {all && (
            <p className="no-changes">
              Releases up to {LAST_EARLY_RELEASE} list new features and the main
              fix only.
            </p>
          )}
          {changeGroups(changes, running, all, built).map((group) => (
            <section key={group.title} className="release">
              <h3>
                {group.title}
                {group.date && (
                  <span className="release-date"> · {group.date}</span>
                )}
              </h3>
              {group.entries.length > 0 ? (
                <ul className="changes">
                  {group.entries.map((change, i) => (
                    <li key={i}>
                      <span className={`change-kind change-${change.kind}`}>
                        {KIND_LABELS[change.kind]}
                      </span>{" "}
                      {change.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="no-changes">No visible changes.</p>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
