import { useEffect, useState } from "react";
import {
  canPromptInstall,
  installTip,
  isIOS,
  isInstalled,
  onInstallChange,
  promptInstall,
} from "./install";
import { loadPreference, savePreference } from "./storage";

/**
 * A tip on the start page to install the app: the browser's own install
 * button where it offers one, the Share menu on iPhones and iPads. Once
 * dismissed or installed, it's gone for good.
 */
export function InstallTip() {
  const [dismissed, setDismissed] = useState(
    () => loadPreference("install-tip-dismissed") === true,
  );
  // Re-read the browser's state whenever it changes.
  const [, setVersion] = useState(0);
  useEffect(() => onInstallChange(() => setVersion((v) => v + 1)), []);

  const tip = installTip({
    installed: isInstalled(),
    dismissed,
    canPrompt: canPromptInstall(),
    ios: isIOS(navigator.userAgent, navigator.maxTouchPoints),
  });
  if (!tip) return null;

  function dismiss() {
    setDismissed(true);
    savePreference("install-tip-dismissed", true);
  }

  return (
    <aside className="install-tip" aria-label="Install the app">
      {tip === "prompt" ? (
        <>
          <p>
            Install the app to practise from your home screen or dock, with your
            stats kept.
          </p>
          <button
            type="button"
            className="filled"
            onClick={() => void promptInstall()}
          >
            Install
          </button>
          <button type="button" onClick={dismiss}>
            Not now
          </button>
        </>
      ) : (
        <>
          <p>
            To keep your stats, add the app to your Home Screen: tap{" "}
            <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
            Practise there from then on: it keeps its own stats, apart from
            Safari's.
          </p>
          <button type="button" onClick={dismiss}>
            Got it
          </button>
        </>
      )}
    </aside>
  );
}
