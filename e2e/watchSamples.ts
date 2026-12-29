import type { Page } from "@playwright/test";
import { expect } from "./clock";

// Count actual sample starts after the question, even if a second tap
// interrupts playback before the first piano highlight is drawn.
export async function watchSamples(page: Page) {
  const count = await page.evaluateHandle(() => {
    const source = AudioBufferSourceNode.prototype;
    const start = source.start;
    let starts = 0;
    source.start = function (...args) {
      starts++;
      start.apply(this, args);
    };
    return () => starts;
  });
  return () => count.evaluate((read) => read());
}

export async function expectSilence(page: Page, starts: () => Promise<number>) {
  // Include the double-tap window and the piano's scheduling delay.
  await page.waitForTimeout(500);
  expect(await starts()).toBe(0);
}
