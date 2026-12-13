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
            {__OFFLINE__ &&
              " Open it once while you're online, and it can then be used offline too."}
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
            <strong>Install Great Ear on this device</strong> to keep your
            stats. This browser installs apps from its own menu:
          </p>
          <ol>
            <li>
              Tap <strong>Share</strong>{" "}
              <svg
                className="share-icon"
                viewBox="0 0 24 24"
                aria-hidden="true"
                width="18"
                height="18"
              >
                <path
                  d="M12 3v12M7.5 7.5 12 3l4.5 4.5M7 10H5v11h14V10h-2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              . In Safari it's in the toolbar; in Firefox or Chrome, open the
              browser's menu first.
            </li>
            <li>
              Choose <strong>Add to Home Screen</strong>.
            </li>
            <li>
              Tap <strong>Add</strong>.
            </li>
          </ol>
          <p>
            Then practise in the installed app: it keeps its own stats, apart
            from the browser's.
            {__OFFLINE__ &&
              " Open it once while you're online, and it can then be used offline too."}
          </p>
          <button type="button" onClick={dismiss}>
            Hide this tip
          </button>
        </>
      )}
    </aside>
  );
}
