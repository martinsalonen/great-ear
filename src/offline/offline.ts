/**
 * The app's side of offline use (#42): registers the service worker
 * (worker.js), looks for new versions, and knows what to tell the learner.
 */

/**
 * - "saving": not ready, or it can't be: the app works online as usual.
 * - "ready": every file is saved, and this page is looked after.
 * - "update": ready, and a newer version waits for every copy to be closed.
 * - "replace": files are missing, but a newer version with all of its own
 *   waits for every copy to be closed.
 * - "removed": offline use was switched off while this page was open. It
 *   keeps working, but the next opening needs a connection.
 */
export type OfflineStatus =
  "saving" | "ready" | "update" | "replace" | "removed";

/** The browser lock that every page using the saved files shares. */
const IN_USE = "great-ear-offline";

/** How long to wait between looks for a new version. */
export const CHECK_EVERY_MS = 60 * 60 * 1000;

/** Whether it's time to look for a new version again. */
export function checkDue(now: number, last: number): boolean {
  // A clock that was set back mustn't stop the checks.
  return now - last >= CHECK_EVERY_MS || now < last;
}

let status: OfflineStatus = "saving";
const listeners = new Set<() => void>();

export function offlineStatus(): OfflineStatus {
  return status;
}

/** Calls `listener` whenever the status changes; returns the undo. */
export function onOfflineChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setStatus(next: OfflineStatus) {
  if (next === status) return;
  status = next;
  for (const listener of listeners) listener();
}

/** Whether an update may take over now: see onlyCopy. */
let alone = false;

/** The waiting version can't take over now: don't offer it again. */
let declined = false;

/** How long an update may take to decide whether it can take over. */
const DECIDE_WITHIN_MS = 4000;

/**
 * Whether this is the only open copy of the app, as far as the last look
 * (checkOnlyCopy) could tell. Not known in a browser without locks, so false.
 */
export function onlyCopy(): boolean {
  return alone;
}

function setAlone(next: boolean) {
  if (next === alone) return;
  alone = next;
  for (const listener of listeners) listener();
}

/** Counts the open pages that use the saved files, by the lock they share. */
export async function checkOnlyCopy(): Promise<void> {
  const held = (await navigator.locks?.query())?.held ?? [];
  const copies = held.filter((lock) => lock.name === IN_USE).length;
  setAlone(copies === 1 && !declined);
}

/** The address of the script this page runs, such as /assets/index-….js. */
function ownScript(): string | null {
  const script = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  );
  return script && new URL(script.src).pathname;
}

/** Asks a worker something: its answer, or null if there's none after 5 s. */
function ask(worker: ServiceWorker, question: object): Promise<unknown> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const finish = (answer: unknown) => {
      clearTimeout(timeout);
      port1.close();
      resolve(answer);
    };
    const timeout = setTimeout(() => finish(null), 5000);
    port1.onmessage = (event) => finish(event.data);
    worker.postMessage(question, [port2]);
  });
}

/** The question being asked, so that several callers share one answer. */
let asking: { worker: ServiceWorker; answer: Promise<boolean> } | null = null;

/**
 * Asks the worker in charge whether everything is saved. Each question keeps
 * the worker busy, and a browser can't replace a busy worker, so it's asked
 * only when the answer may have changed, and never because of an update.
 */
function askReady(worker: ServiceWorker): Promise<boolean> {
  if (asking?.worker === worker) return asking.answer;
  const answer = ask(worker, { type: "ready?", script: ownScript() }).then(
    (ready) => {
      if (asking?.worker === worker) asking = null;
      return ready === true;
    },
  );
  asking = { worker, answer };
  return answer;
}

// Going Back to a separately loaded page leaves React's update state
// behind. Keep just the deadline in this tab, never in the practice saves.
const UPDATING = "great-ear:updating-until";

function markUpdate(until: number | null) {
  try {
    if (until === null) sessionStorage.removeItem(UPDATING);
    else sessionStorage.setItem(UPDATING, String(until));
  } catch {
    // Storage can be disabled. Navigation within the page still waits.
  }
}

function reloadAfterUpdate() {
  markUpdate(null);
  // Back or Forward within this document can cancel the pending reload.
  // Try again at the latest address until the new page replaces this one.
  window.addEventListener("popstate", reloadAfterUpdate);
  location.reload();
}

/** A previous page in this tab asked the worker to take over. Let it
 * finish before starting a new exercise. If the request failed or the
 * worker already changed before we loaded, the deadline ends the wait. */
export function finishingUpdate(): boolean {
  if (!("serviceWorker" in navigator)) return false;
  let remaining: number;
  try {
    remaining = Number(sessionStorage.getItem(UPDATING)) - Date.now();
  } catch {
    return false;
  }
  if (!(remaining > 0 && remaining <= DECIDE_WITHIN_MS)) return false;
  const finish = () => {
    clearTimeout(timer);
    navigator.serviceWorker.removeEventListener("controllerchange", finish);
    reloadAfterUpdate();
  };
  const timer = setTimeout(finish, remaining);
  navigator.serviceWorker.addEventListener("controllerchange", finish);
  return true;
}

/**
 * Changes to the waiting version at once, because the learner asked for it:
 * its worker takes over and the page loads again. Resolves only if that
 * didn't happen. Then the new version waits as usual: another copy of the app
 * is open, some of its files are gone, or it doesn't know the question.
 */
export async function updateNow(): Promise<void> {
  // From the tap on, whatever takes the time: later, the learner may be in the
  // middle of a question.
  const until = Date.now() + DECIDE_WITHIN_MS;
  const workers = navigator.serviceWorker;
  const waiting = (await workers.getRegistration())?.waiting;
  if (Date.now() > until) return;
  // Not before the new worker is in charge: the old one would answer with its
  // own page. And whenever it is, even long after this gave up: the page
  // mustn't go on with another version's worker.
  workers.addEventListener("controllerchange", reloadAfterUpdate);
  markUpdate(until);
  try {
    const answer =
      waiting && (await ask(waiting, { type: "take over", until }));
    if (answer === "yes") {
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
    declined = answer !== "open elsewhere";
    setAlone(false);
  } finally {
    markUpdate(null);
  }
}

/**
 * Works out the status again. Without a worker in charge of this page, it
 * isn't ready, even if the files are saved: they wouldn't be used.
 */
export async function refreshOffline(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const workers = navigator.serviceWorker;
  const { controller } = workers;
  const registration = await workers.getRegistration();
  if (!registration) {
    setStatus(controller ? "removed" : "saving");
    return;
  }
  // Leave the old worker alone while its replacement arrives.
  if (controller && registration.installing) return;
  const ready = controller !== null && (await askReady(controller));
  // Another worker took charge meanwhile: that has its own refresh.
  if (workers.controller !== controller) return;
  await checkOnlyCopy().catch(() => undefined);
  // A first version waits too, for a moment, but it has none to replace.
  const replacement = registration.waiting && registration.active;
  if (ready) setStatus(replacement ? "update" : "ready");
  else setStatus(replacement ? "replace" : "saving");
}

/**
 * Shows that this page uses the saved files, until it's closed: clearOffline
 * leaves them alone meanwhile. Resolves once a cleanup that's running, if
 * any, has finished, so it can't delete what's saved from then on.
 */
function holdFiles(): Promise<void> {
  return new Promise((resolve) => {
    if (!navigator.locks) {
      resolve();
      return;
    }
    navigator.locks
      .request(IN_USE, { mode: "shared" }, () => {
        resolve();
        return new Promise(() => undefined);
      })
      .catch(() => resolve());
  });
}

/**
 * Starts offline use. Never fails: where a browser can't or won't (private
 * browsing, no room), the app works online as usual.
 */
export function startOffline(): void {
  if (!("serviceWorker" in navigator)) return;
  const workers = navigator.serviceWorker;
  const refresh = () => void refreshOffline().catch(() => undefined);
  const watched = new WeakSet<ServiceWorkerRegistration>();
  let lastCheck = 0;

  /**
   * Whether an update is waiting, or offline use was switched off. What's
   * saved for this page is the same as before, so it doesn't ask the worker.
   */
  const noteUpdate = () =>
    void workers.getRegistration().then(
      (registration) => {
        if (registration && (status === "ready" || status === "update")) {
          setStatus(registration.waiting ? "update" : "ready");
        } else {
          refresh();
        }
      },
      () => undefined,
    );

  function watch(registration: ServiceWorkerRegistration) {
    if (watched.has(registration)) return;
    watched.add(registration);
    const follow = (worker: ServiceWorker | null) =>
      worker?.addEventListener("statechange", () => {
        if (!workers.controller) refresh();
        // The removal worker arrives like an update, and unregisters a
        // moment later, so wait for that before announcing anything.
        else setTimeout(noteUpdate, 1000);
      });
    follow(registration.installing);
    registration.addEventListener("updatefound", () =>
      follow(registration.installing),
    );
  }

  /**
   * Looks for a new version, or registers the worker if there's none yet,
   * which also tries a failed first install again.
   */
  async function check() {
    lastCheck = Date.now();
    if (workers.controller) {
      // Never register again here: that would bring back a worker that the
      // removal worker has just removed.
      const registration = await workers.getRegistration();
      if (!registration) return;
      watch(registration);
      await registration.update();
      // Files are missing.
      if (status === "saving") {
        workers.controller.postMessage({ type: "repair" });
      }
      return;
    }
    // updateViaCache: always ask the server for /sw.js, never the browser's
    // own cache.
    watch(await workers.register("/sw.js", { updateViaCache: "none" }));
  }
  // Ask first, and only then look for a new version: see askReady.
  const refreshAndCheck = () =>
    void refreshOffline()
      .then(check)
      .catch(() => undefined);

  workers.addEventListener("controllerchange", refresh);
  // The worker saved missing files again, or the removal worker is done.
  workers.addEventListener("message", (event) => {
    const type = (event.data as { type?: string } | null)?.type;
    if (type === "saved" || type === "removed") refresh();
  });
  workers.startMessages();
  // Phones keep apps open for days, so opening isn't the only time to look.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    // Not everything saved yet: try again now, not in an hour.
    const due = status === "saving" || checkDue(Date.now(), lastCheck);
    if (navigator.onLine && due) refreshAndCheck();
    else refresh();
  });
  // Back online before everything was saved: go on at once.
  window.addEventListener("online", () => {
    if (status === "saving") refreshAndCheck();
  });
  void holdFiles().then(refreshAndCheck);
}

/**
 * With offline use switched off: deletes what it saved on this device, if
 * anything. Having the browser forget the service worker is left to the
 * removal worker: this page may have been slow to load, and offline use
 * switched on again meanwhile. So with a service worker, it does nothing.
 *
 * Another open page may still use the saved files, and may be offline by the
 * time it plays its first sound. Then this leaves them for the next opening.
 * It never waits for that page to close: offline use may be switched on again
 * by then, and it would delete the new version's files. A browser without
 * locks keeps the files.
 */
export async function clearOffline(): Promise<void> {
  if (!("serviceWorker" in navigator) || !("caches" in window)) return;
  await navigator.locks?.request(
    IN_USE,
    { ifAvailable: true },
    async (lock) => {
      if (!lock || (await navigator.serviceWorker.getRegistration())) return;
      for (const name of await caches.keys()) {
        if (name.startsWith("great-ear-")) await caches.delete(name);
      }
    },
  );
}
