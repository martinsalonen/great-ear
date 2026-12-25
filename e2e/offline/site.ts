import {
  test as base,
  expect,
  type Page,
  type Request,
} from "@playwright/test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join } from "node:path";

import { PAGE_ADDRESSES } from "../../src/ui/route";

const ROOT = "node_modules/.cache/offline-builds";

/** The builds builds.mjs prepares. */
export type Build = "v1" | "v1-rebuilt" | "v2" | "staging" | "off" | "hash";

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".txt": "text/plain",
};

/** Added to a file that's "changed": harmless, but another fingerprint. */
const EXTRA = Buffer.from("\n");

/** The headers a build's _headers file gives a path, as Cloudflare does. */
function headersOf(build: Build, path: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const text = readFileSync(join(ROOT, build, "_headers"), "utf8");
  for (const block of text.trim().split("\n\n")) {
    const [pattern = "", ...lines] = block.split("\n");
    const matches = pattern.endsWith("*")
      ? path.startsWith(pattern.slice(0, -1))
      : path === pattern;
    if (!matches) continue;
    for (const line of lines) {
      const set = /^\s+([\w-]+): (.*)$/.exec(line);
      if (set?.[1]) headers[set[1]] = set[2] ?? "";
    }
  }
  return headers;
}

/**
 * A stand-in for the hosting, which a test can deploy to, break and take
 * offline. It's on this machine, so "offline" means that it drops every
 * connection: what the app sees in flight mode, service worker included.
 */
export class Site {
  build: Build = "v1";
  online = true;
  /** Simulate a fault, or hold the response until a promise resolves. */
  readonly broken = new Map<
    string,
    "missing" | "changed" | "dropped" | "slow" | Promise<void>
  >();
  /** Text in /sw.js to replace, to make a worker older, slower or wrong. */
  readonly workerEdits: [from: string, to: string][] = [];
  /** Every path asked for while online, in order. */
  readonly requests: string[] = [];
  private server: Server;

  constructor() {
    this.server = createServer((request, response) => {
      const path = new URL(request.url ?? "/", "http://site").pathname;
      const fault = this.broken.get(path);
      if (!this.online || fault === "dropped") {
        request.socket.destroy();
        return;
      }
      this.requests.push(path);
      const page =
        this.build === "hash" ? path === "/" : PAGE_ADDRESSES.includes(path);
      const file = join(ROOT, this.build, page ? "index.html" : path);
      if (
        fault === "missing" ||
        path === "/_headers" ||
        path === "/_redirects" ||
        !existsSync(file) ||
        !statSync(file).isFile()
      ) {
        response.writeHead(404, { "Cache-Control": "no-store" }).end();
        return;
      }
      response.writeHead(200, {
        ...headersOf(this.build, path),
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      });
      const content =
        path === "/sw.js" ? this.worker(file) : readFileSync(file);
      const body =
        fault === "changed" ? Buffer.concat([content, EXTRA]) : content;
      if (fault instanceof Promise) {
        void fault.then(() => response.end(body));
        return;
      }
      setTimeout(() => response.end(body), fault === "slow" ? 1500 : 0);
    });
  }

  private worker(file: string): Buffer {
    let text = readFileSync(file, "utf8");
    for (const [from, to] of this.workerEdits) {
      if (!text.includes(from)) throw new Error(`not in sw.js: ${from}`);
      text = text.replaceAll(from, to);
    }
    return Buffer.from(text);
  }

  async start(): Promise<string> {
    await new Promise<void>((resolve) =>
      this.server.listen(0, "127.0.0.1", resolve),
    );
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  goOffline() {
    this.online = false;
    this.server.closeAllConnections();
  }
}

/** Each test gets a site of its own, at its own address: nothing is shared. */
export const test = base.extend<{ site: Site }>({
  // Playwright needs the braces, even with nothing in them.
  // eslint-disable-next-line no-empty-pattern
  site: async ({}, use) => {
    const site = new Site();
    await use(site);
    await site.stop();
  },
  baseURL: async ({ site }, use) => {
    await use(await site.start());
  },
});

export { expect };

const READY = "Ready to use offline.";

/** Opens the About page and waits until the app says it's ready. */
export async function openUntilReady(page: Page) {
  await page.goto("/#/about");
  await expectReady(page);
}

export async function expectReady(page: Page) {
  await expect(page.getByText(READY)).toBeVisible({ timeout: 15000 });
}

export async function expectNotReady(page: Page) {
  // It also says so until the worker has answered, so give a wrong "ready"
  // the time to show up.
  await page.waitForTimeout(1000);
  await expect(page.getByText("Not ready to use offline yet.")).toBeVisible();
  await expect(page.getByText(READY)).toHaveCount(0);
}

/**
 * Back or Forward can cancel the home page reload that Update just started.
 * Playwright then reports that cancelled request on the history command.
 * Only accept that error for the interrupted reload, and check the destination.
 */
export async function navigateDuringUpdate(
  page: Page,
  direction: "Back" | "Forward",
) {
  const home = new URL(page.url());
  home.hash = ""; // The request omits the fragment of an old bookmark.
  let cancelled = false;
  function failed(request: Request) {
    if (
      request.isNavigationRequest() &&
      request.url() === home.href &&
      request.failure()?.errorText === "net::ERR_ABORTED"
    )
      cancelled = true;
  }
  page.on("requestfailed", failed);
  try {
    if (direction === "Forward") await page.goForward();
    else await page.goBack();
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("net::ERR_ABORTED")))
      throw error;
    expect(cancelled).toBe(true);
  } finally {
    page.off("requestfailed", failed);
  }
  await expect(page).toHaveURL("/intervals");
}

/** Plays a question in the Intervals exercise: the piano has to load. */
export async function practise(page: Page) {
  if (new URL(page.url()).pathname !== "/intervals") {
    const back = page.getByRole("link", { name: "All exercises" });
    if (await back.isVisible()) await back.click(); // not on the start page
    await page.getByRole("link", { name: /^Intervals/ }).click();
  }
  await page.getByRole("button", { name: /^(Play|Replay)$/ }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(page.getByText("Couldn't load the piano sounds.")).toHaveCount(
    0,
  );
  await page
    .getByRole("group", { name: "Answers" })
    .getByRole("button")
    .first()
    .click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
}

/** The names of the app's stores on the device. */
export const stores = (page: Page) =>
  page.evaluate(async () =>
    (await caches.keys()).filter((name) => name.startsWith("great-ear-")),
  );

/** How many service workers the browser has for the site. */
export const workers = (page: Page) =>
  page.evaluate(
    async () => (await navigator.serviceWorker.getRegistrations()).length,
  );

/** The intervals exercise's saved stats. */
export const stats = (page: Page) =>
  page.evaluate(() => localStorage.getItem("great-ear:intervals"));

/** The build label in the footer. */
export const label = (page: Page) =>
  page.getByRole("contentinfo").getByRole("listitem").first();
