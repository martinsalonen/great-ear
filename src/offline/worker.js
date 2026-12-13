/*
 * The service worker: a script the browser runs between the app and the
 * network. It saves every file of one build on the device, and answers from
 * those copies, so the app opens and plays without a connection (#42).
 *
 * scripts/hosting-files.mjs writes it to /sw.js with BUILD filled in. The
 * browser compares /sw.js with the copy it has, so each build's differs, and
 * a new one is a new version. That one saves its own files next to the old
 * ones, then waits until every open copy of the app is closed: practice is
 * never interrupted, and two versions' files never mix.
 *
 * It never touches localStorage, where the settings and stats are; a service
 * worker can't even reach it.
 */

/**
 * - store: the name of this build's store, from its files' fingerprints.
 * - files: every file's address and fingerprint (SHA-256).
 */
const BUILD = __BUILD__;

/** Every store of ours starts with this; nothing else is ever deleted. */
const PREFIX = "great-ear-";

const listed = new Set(BUILD.files.map((file) => file.url));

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
}

/** The saved copy of a listed file, or undefined. */
async function savedCopy(url) {
  try {
    // ignoreVary: the server varies files only by compression.
    return await caches.match(url, {
      cacheName: BUILD.store,
      ignoreVary: true,
    });
  } catch {
    return undefined; // storage is unavailable
  }
}

/** Whether every file is saved. Browsers may delete some or all of them. */
async function checkComplete() {
  try {
    if (!(await caches.has(BUILD.store))) return false;
    const store = await caches.open(BUILD.store);
    const saved = new Set(
      (await store.keys()).map((request) => {
        const { pathname, search } = new URL(request.url);
        return pathname + search;
      }),
    );
    return BUILD.files.every((file) => saved.has(file.url));
  } catch {
    return false;
  }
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
 * files could otherwise belong to different builds.
 */
async function answer(event, url) {
  if (await isComplete()) {
    const saved = await savedCopy(url);
    if (saved) return saved;
    complete = null; // deleted since the check
  }
  event.waitUntil(repair());
  try {
    const response = await fetch(event.request);
    if (response.ok) return response;
    return (await savedCopy(url)) ?? response;
  } catch (error) {
    const saved = await savedCopy(url);
    if (saved) return saved;
    throw error;
  }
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

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Every copy of the older version is closed by now. A store that isn't
      // ours may belong to a newer version that's being saved right now.
      if (!self.registration.installing) {
        for (const name of await caches.keys()) {
          if (name.startsWith(PREFIX) && name !== BUILD.store) {
            await caches.delete(name);
          }
        }
      }
      // The page that installed the first version is looked after from now
      // on, not only from its next visit: the piano loads at the first Play.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { origin, pathname, search } = new URL(request.url);
  if (origin !== self.location.origin) return;
  const opening = request.mode === "navigate";
  if (opening) complete = null; // check again whenever the app opens
  // The app is one page; a link to it may carry a query, such as ?source=….
  const url = opening && pathname === "/" ? "/" : pathname + search;
  if (listed.has(url)) event.respondWith(answer(event, url));
});

/**
 * Messages from the app (src/offline/offline.ts):
 * - "ready?" asks whether it can be used offline: every file is saved, the
 *   script the page runs among them.
 * - "repair" has missing files saved again, such as when the connection is
 *   back.
 */
self.addEventListener("message", (event) => {
  if (event.data?.type === "repair") event.waitUntil(repair());
  if (event.data?.type !== "ready?") return;
  const { script } = event.data;
  event.waitUntil(
    (async () => {
      complete = null;
      event.ports[0]?.postMessage((await isComplete()) && listed.has(script));
    })(),
  );
});
