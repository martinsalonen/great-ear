/*
 * The service worker: a script the browser runs between the app and the
 * network. It saves every file of one build on the device, and answers from
 * those copies, so the app opens and plays without a connection (#42).
 *
 * scripts/hosting-files.mjs writes it to /sw.js with BUILD filled in. The
 * browser compares /sw.js with the copy it has, so each build's differs, and
 * a new one is a new version. That one saves its own files next to the old
 * ones, then waits until every open copy of the app is closed, or until the
 * learner taps Update in the only one: practice is never interrupted, and two
 * versions' files never mix.
 *
 * It never touches localStorage, where the settings and stats are; a service
 * worker can't even reach it.
 */

/**
 * - store: the name of this build's store, from its files' fingerprints.
 * - pages: addresses that all open the same saved HTML.
 * - files: every file's address and fingerprint (SHA-256).
 */
const BUILD = __BUILD__;

/** Every store of ours starts with this; nothing else is ever deleted. */
const PREFIX = "great-ear-";

const listed = new Set(BUILD.files.map((file) => file.url));

/**
 * Where a store keeps the list of its own files, so that a later version can
 * tell whether they're all there. Not a page of the site.
 */
const LIST = "/saved-files-list";

/**
 * Downloads and saves every file, or none: addAll stores nothing unless every
 * download succeeds, and the browser fails one that doesn't match its
 * fingerprint, such as a file from another version in the middle of a deploy.
 */
async function saveAll() {
  const requests = BUILD.files.map(
    ({ url, integrity }) =>
      new Request(url, { cache: "no-store", integrity, redirect: "error" }),
  );
  const store = await caches.open(BUILD.store);
  await store.addAll(requests);
  await store.put(LIST, new Response(JSON.stringify([...listed])));
}

/** A store's copy of a file, or undefined. */
async function savedCopy(url, store = BUILD.store) {
  try {
    // ignoreVary: the server varies files only by compression.
    return await caches.match(url, { cacheName: store, ignoreVary: true });
  } catch {
    return undefined; // storage is unavailable
  }
}

/** Whether a store has all of these files. Browsers may delete some or all. */
async function hasAll(name, urls) {
  try {
    if (!(await caches.has(name))) return false;
    const store = await caches.open(name);
    const saved = new Set(
      (await store.keys()).map((request) => {
        const { pathname, search } = new URL(request.url);
        return pathname + search;
      }),
    );
    return urls.every((url) => saved.has(url));
  } catch {
    return false;
  }
}

/** Whether every file of this version is saved. */
const checkComplete = () => hasAll(BUILD.store, [...listed]);

/** What other versions saved, the oldest first. */
const otherStores = async () =>
  (await caches.keys()).filter(
    (name) => name.startsWith(PREFIX) && name !== BUILD.store,
  );

/** A store of another version that has all of its own files, or null. */
async function findFallback() {
  for (const name of await otherStores()) {
    const list = await (await savedCopy(LIST, name))?.json();
    if (list && (await hasAll(name, list))) return name;
  }
  return null;
}

/**
 * The store each page was opened from, where it wasn't this version's: such a
 * page runs the older version, and gets all of that one's files. If the
 * browser restarts this worker, it's forgotten. Scripts and sounds still come
 * from the older version (olderCopy), but the version shown may be this one's.
 */
const openedFrom = new Map();

/** The page of another whole version, for the page that's being opened. */
async function fallbackPage(event, url) {
  const name = await findFallback().catch(() => null);
  if (!name) return undefined;
  const page = await savedCopy(url, name);
  if (page && event.resultingClientId) {
    openedFrom.set(event.resultingClientId, name);
  }
  return page;
}

/** The last check's answer, remembered between page loads. */
let complete = null;

function isComplete() {
  complete ??= checkComplete();
  return complete;
}

let repairing = null;

/**
 * Saves the files again after some went missing. Not with a newer build on
 * its way or waiting: that one has its own files, and this one's are no
 * longer on the site. If it isn't known yet, the fingerprints don't match and
 * nothing changes.
 */
function repair() {
  const { installing, waiting } = self.registration;
  if (installing || waiting) return Promise.resolve();
  repairing ??= saveAll()
    .then(async () => {
      complete = null;
      // The app may say that it's ready again.
      for (const client of await self.clients.matchAll()) {
        client.postMessage({ type: "saved" });
      }
    })
    .catch(() => undefined)
    .finally(() => {
      repairing = null;
    });
  return repairing;
}

/**
 * Answers a request for a listed file. With every file saved, from the store
 * only. With some missing, from the network if it answers: saved and new
 * files could otherwise belong to different builds. If the page itself can't
 * be had that way, the app opens as the version before, if that's still whole.
 */
async function answer(event, url) {
  const opening = event.request.mode === "navigate";
  // Not when a page is opened or loaded again: that may get another version.
  const older = !opening && openedFrom.get(event.clientId);
  const its = older && (await savedCopy(url, older));
  if (its) return its;
  if (await isComplete()) {
    const saved = await savedCopy(url);
    if (saved) return saved;
    complete = null; // deleted since the check
  }
  event.waitUntil(repair());
  let response, failure;
  try {
    response = await fetch(event.request);
    if (response.ok) return response;
  } catch (error) {
    failure = error;
  }
  const saved =
    (opening && (await fallbackPage(event, url))) ||
    (await savedCopy(url)) ||
    (isAsset(url) && (await anyCopy(event.request)));
  if (saved) return saved;
  if (response) return response;
  throw failure;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // Already there if a newer version was rolled back before it took over:
      // then the worker in charge is this same build, and uses the store.
      const inUse = await caches.has(BUILD.store);
      try {
        await saveAll();
      } catch (error) {
        // This version isn't used; the browser tries again later.
        if (!inUse) await caches.delete(BUILD.store);
        throw error;
      }
    })(),
  );
});

/** Every open page of the app, also those that another version looks after. */
const openPages = () =>
  self.clients.matchAll({ type: "window", includeUncontrolled: true });

/** Set by a tap on Update: this version starts while a page is open. */
let takingOver = false;

/**
 * Deletes what other versions saved, but only once every file of this one is
 * there: until then, they're what opens offline. Not with a newer version on
 * its way or waiting either: one store is its. The names come first, so a
 * store made after that check isn't among them.
 */
async function deleteOtherStores() {
  const names = await otherStores();
  if (names.length === 0 || !(await checkComplete())) return;
  const { installing, waiting } = self.registration;
  if (installing || waiting) return;
  for (const name of names) await caches.delete(name);
}

/**
 * How many open pages use saved files, of any version: each holds this lock
 * (offline.ts). Without locks there's no Update button either.
 */
async function pagesInUse() {
  const held = (await navigator.locks?.query())?.held ?? [];
  return held.filter((lock) => lock.name === "great-ear-offline").length;
}

/**
 * After a tap on Update, the older version's files stay until the page that
 * asks here is the only one: see olderCopy. A page that has just closed or
 * loaded again can still count for a moment, so it looks a few times. If
 * another one stays open, the next opening tries again.
 */
async function tidyUp() {
  for (let look = 0; look < 3; look++) {
    if ((await otherStores()).length === 0) return;
    if ((await pagesInUse()) === 1) return deleteOtherStores();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Otherwise every copy of the older version is closed by now.
      if (!takingOver) await deleteOtherStores();
      // The page that installed the first version is looked after from now
      // on, not only from its next visit: the piano loads at the first Play.
      await self.clients.claim();
    })(),
  );
});

/**
 * Scripts, styles and sounds have their content's fingerprint in their names,
 * so a copy is the right one whichever version saved it.
 */
const isAsset = (url) => url.startsWith("/assets/");

const anyCopy = (request) =>
  caches.match(request, { ignoreVary: true }).catch(() => undefined);

/**
 * One of those that only the version before has, for a page that opened just
 * as this one took over: without it, the page would be blank or silent.
 */
async function olderCopy(request) {
  return (await anyCopy(request)) ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { origin, pathname, search } = new URL(request.url);
  if (origin !== self.location.origin) return;
  const opening = request.mode === "navigate";
  if (opening) complete = null; // check again whenever the app opens
  // Only known pages share the saved HTML, even with a query like ?source=….
  const url =
    opening && BUILD.pages.includes(pathname) ? "/" : pathname + search;
  if (listed.has(url)) event.respondWith(answer(event, url));
  else if (isAsset(url)) {
    event.respondWith(olderCopy(request));
  }
});

/**
 * Takes over from the older version without waiting for it to be closed, if
 * that's safe, and says what it decided:
 * - "incomplete": some of this version's files are gone, and offline it
 *   couldn't open. It tries to save them again, for the next time.
 * - "open elsewhere": not only the page that asked is open.
 * - "too late": that page no longer waits for it (`until`, a time).
 */
async function takeOver(event, until) {
  if (!(await checkComplete())) {
    event.waitUntil(saveAll().catch(() => undefined));
    return "incomplete";
  }
  if ((await openPages()).length !== 1) return "open elsewhere";
  if (Date.now() > until) return "too late";
  takingOver = true;
  // Not awaited: some browsers wait for this event to end first.
  void self.skipWaiting();
  return "yes";
}

/**
 * Messages from the app (src/offline/offline.ts):
 * - "ready?" asks whether it can be used offline: every file is saved, the
 *   script the page runs among them.
 * - "repair" has missing files saved again, such as when the connection is
 *   back.
 * - "take over" asks this version, which is waiting, to start now: the
 *   learner tapped Update. It never does so by itself.
 */
self.addEventListener("message", (event) => {
  const { type, script, until } = event.data ?? {};
  const reply = (answer) => event.ports[0]?.postMessage(answer);
  if (type === "repair") event.waitUntil(repair());
  if (type === "take over") {
    event.waitUntil(takeOver(event, until).then(reply));
  }
  if (type !== "ready?") return;
  event.waitUntil(
    (async () => {
      complete = null;
      const ready = (await isComplete()) && listed.has(script);
      reply(ready);
      // Never with an update on its way: it can't replace a busy worker.
      const { installing, waiting } = self.registration;
      if (ready && !installing && !waiting) await tidyUp();
    })(),
  );
});
