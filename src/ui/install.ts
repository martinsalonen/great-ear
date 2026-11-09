/**
 * Installing the app (public/manifest.json) from inside it: Chrome and
 * Android offer a real install prompt, iPhones and iPads need the Share
 * menu. The start page shows a tip for whichever applies (InstallTip.tsx).
 */

/** Chrome's install prompt event; not in TypeScript's own DOM types. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

/**
 * Starts listening for the browser's offer to install. Call it once, before
 * the app renders: Chrome may make the offer as soon as the page loads.
 */
export function listenForInstall(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    // Keep the browser's own mini prompt away; the start page offers it.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    notify();
  });
}

/** Calls `listener` whenever the install state changes; returns the undo. */
export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether the browser has offered to install the app. */
export function canPromptInstall(): boolean {
  return deferred !== null;
}

/** Shows the browser's install dialog; true if the person installed. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === "accepted") installed = true;
  notify();
  return outcome === "accepted";
}

/** Whether this is the installed app rather than a browser tab. */
export function isInstalled(): boolean {
  return (
    installed ||
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/**
 * Whether this is an iPhone or iPad, where installing goes through the
 * Share menu. iPads ask for desktop sites and say "Macintosh", so a Mac
 * with a touch screen counts too.
 */
export function isIOS(userAgent: string, maxTouchPoints: number): boolean {
  return (
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  );
}

export type InstallTip = "prompt" | "ios" | null;

/**
 * Which tip the start page shows: none once installed or dismissed; the
 * browser's install button where it's offered; on iPhones and iPads, how to
 * use the Share menu; otherwise none.
 */
export function installTip(state: {
  installed: boolean;
  dismissed: boolean;
  canPrompt: boolean;
  ios: boolean;
}): InstallTip {
  if (state.installed || state.dismissed) return null;
  if (state.canPrompt) return "prompt";
  if (state.ios) return "ios";
  return null;
}
