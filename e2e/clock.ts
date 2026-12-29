import {
  expect as standard,
  test as standardTest,
  type BrowserContext,
  type Locator,
  type Request,
} from "@playwright/test";

/*
 * A clock that the tests wind on, so that they don't sit through the piano.
 *
 * Playwright's page clock replaces the page's timers, animation frames and
 * performance.now(). Here the audio clock follows it too, as the app times
 * what it shows by all of them. They run at the usual speed until something
 * winds them on, and then every timer and frame on the way still runs, in
 * order: the page goes through the same steps, only sooner. The sound itself
 * still renders in real time, so these tests can't tell if it keeps up.
 */

/** What the running test's pages do. Each worker runs one test at a time. */
let context: BrowserContext;
const requests = new Set<Request>();

type AudioPage = typeof globalThis & { audioPending?: Set<Promise<unknown>> };

export const test = standardTest.extend({
  context: async ({ context: given }, use) => {
    context = given;
    requests.clear();
    context.on("request", (request) => requests.add(request));
    context.on("requestfinished", (request) => requests.delete(request));
    context.on("requestfailed", (request) => requests.delete(request));
    await context.clock.install();
    await context.addInitScript(() => {
      // Playwright's clock only logs what a timer or a frame throws. Report
      // it as the browser would, for the tests that listen for page errors.
      for (const name of [
        "setTimeout",
        "setInterval",
        "requestAnimationFrame",
      ] as const) {
        const schedule = window[name] as (...args: unknown[]) => number;
        const reporting = (run: unknown, ...others: unknown[]) =>
          schedule(
            typeof run === "function"
              ? (...args: unknown[]) => {
                  try {
                    run(...args);
                  } catch (error) {
                    reportError(error);
                  }
                }
              : run,
            ...others,
          );
        Object.assign(window, { [name]: reporting });
      }

      const proto = BaseAudioContext.prototype;
      const { get } = Object.getOwnPropertyDescriptor(proto, "currentTime")!;
      const clocks = new WeakMap<AudioContext, () => number>();

      // Like the real one, it stands still while the context isn't running.
      function follow(context: AudioContext) {
        let time = 0;
        let last = performance.now();
        let running = context.state === "running";
        function read() {
          const now = performance.now();
          if (running) time += (now - last) / 1000;
          last = now;
          running = context.state === "running";
          return time;
        }
        context.addEventListener("statechange", read);
        return read;
      }

      Object.defineProperty(proto, "currentTime", {
        configurable: true,
        get(this: BaseAudioContext) {
          if (!(this instanceof AudioContext)) return get!.call(this) as number;
          let read = clocks.get(this);
          if (!read) clocks.set(this, (read = follow(this)));
          return read();
        },
      });

      // Starting the audio and decoding samples take real time.
      const pending = ((window as AudioPage).audioPending = new Set());
      function track<T>(work: Promise<T>) {
        const settled = () => pending.delete(work);
        pending.add(work);
        work.then(settled, settled);
        return work;
      }
      const { decodeAudioData } = proto;
      proto.decodeAudioData = function (...args) {
        return track(decodeAudioData.apply(this, args));
      };
      const { resume } = AudioContext.prototype;
      AudioContext.prototype.resume = function () {
        return track(resume.call(this));
      };
    });
    await use(context);
  },
});

/** How far to wind the clock between checks, in ms: less than any note. */
const STEP = 100;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether a page still waits for something the clock can't bring sooner. */
async function loading() {
  if (requests.size > 0) return true;
  try {
    const pending = await Promise.all(
      context.pages().map((page) =>
        page.evaluate(() => {
          // Reading the time brings the clock up to date. Winding it on
          // would otherwise drop what has passed since it was last read.
          performance.now();
          return (window as AudioPage).audioPending?.size ?? 0;
        }),
      ),
    );
    return pending.some((count) => count > 0);
  } catch {
    return true; // on its way to another page
  }
}

/**
 * Checks until it holds, winding the clock on in between. The page gets as
 * much time as the timeout allows, as if the test had waited, so something
 * that comes too late still fails. Time that passes by itself counts too.
 */
async function windUntil<Checks>(
  now: (left: number) => Promise<Checks>,
  check: (checks: Checks) => Promise<void>,
  mayPass: (error: unknown) => boolean,
  timeout: number,
) {
  let left = timeout || Infinity; // 0 is no limit, as in Playwright
  let since = Date.now();
  for (;;) {
    // Outside the try: an error in a poll's own function ends it.
    const checks = await now(left);
    try {
      return await check(checks);
    } catch (error) {
      if (left <= 0 || !mayPass(error)) throw error;
    }
    const wait = await loading();
    if (wait) await sleep(20);
    left -= Date.now() - since;
    if (!wait && left > 0) {
      const step = Math.min(left, STEP);
      await context.clock.runFor(step);
      left -= step;
    }
    since = Date.now();
  }
}

/** Winds the clock on by a set time, for what mustn't happen during it. */
export async function playFor(ms: number) {
  for (let left = ms; left > 0; left -= STEP)
    await context.clock.runFor(Math.min(left, STEP));
}

type Matchers = Record<string, (...args: unknown[]) => Promise<void>>;

/**
 * Matchers that wind the clock on until they hold. `now` gives Playwright's
 * own, to check once, and `mayPass` tells which errors are worth another try.
 */
function winding(
  now: (left: number) => Promise<{ not: unknown }>,
  mayPass: (error: unknown) => boolean,
  timeout = 5000,
  not = false,
): object {
  return new Proxy(
    {},
    {
      get(_, name: string) {
        if (name === "not") return winding(now, mayPass, timeout, !not);
        return async function assertion(...args: unknown[]) {
          const called = new Error();
          Error.captureStackTrace(called, assertion);
          const options = args.at(-1);
          if (options && typeof options === "object" && "timeout" in options) {
            const { timeout: given, ...others } = options;
            if (given !== undefined) timeout = Number(given);
            args = [...args.slice(0, -1), others];
          }
          try {
            await windUntil(
              now,
              async (matchers) =>
                ((not ? matchers.not : matchers) as Matchers)[name]!(...args),
              mayPass,
              timeout,
            );
          } catch (error) {
            // Report the line in the test, not one here.
            if (error instanceof Error && called.stack)
              error.stack = `${error.message}\n${called.stack.replace(/^.*\n/, "")}`;
            throw error;
          }
        };
      },
    },
  );
}

const once = standard.configure({ timeout: 1 });

/**
 * Whether Playwright ran out of time. It gives up at once on other errors,
 * such as a locator that matches several elements.
 */
const timedOut = (error: unknown) =>
  (error as { matcherResult?: { timeout?: number } }).matcherResult?.timeout !==
  undefined;

/** What a poll's function gives, unless it takes longer than what's left. */
async function lookWithin(look: () => unknown, left: number) {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    if (left === Infinity) return;
    timer = setTimeout(
      () => reject(new Error("The poll's function ran out of time")),
      Math.max(left, 20), // for the last look, when the time is up
    );
  });
  try {
    return await Promise.race([look(), late]);
  } finally {
    clearTimeout(timer);
  }
}

const isLocator = (value: unknown): value is Locator =>
  typeof (value as Locator | null)?.page === "function";

/**
 * Playwright's expect, except that an assertion about a locator winds the
 * clock on while it waits, a step at a time, checking after each. So does
 * expect.poll.
 */
export const expect = new Proxy(standard, {
  apply(target, self, args: [unknown, string?]) {
    const [value, message] = args;
    if (!isLocator(value)) return Reflect.apply(target, self, args) as unknown;
    return winding(() => Promise.resolve(once(value, message)), timedOut);
  },
  get(target, name) {
    if (name !== "poll") return Reflect.get(target, name) as unknown;
    return (
      look: () => unknown,
      options: { message?: string; timeout?: number } = {},
    ) =>
      winding(
        async (left) => standard(await lookWithin(look, left), options.message),
        () => true,
        options.timeout,
      );
  },
});
