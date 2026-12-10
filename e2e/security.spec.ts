import { expect, test } from "@playwright/test";
import { SECURITY_HEADERS } from "../src/securityHeaders";

/**
 * The preview server sends the same security headers as production
 * (vite.config.ts), so this walks through the whole app under the real
 * Content Security Policy and fails on anything the browser blocks.
 */
test("sends the security headers, and the app works within them", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content.Security.Policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  // Also catch violations reported as events, before any of the app runs.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { cspViolations: string[] }).cspViolations = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.effectiveDirective} ${event.blockedURI}`);
    });
  });

  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(headers[name.toLowerCase()], name).toBe(value);
  }

  // The quiz: load the piano, play, answer, hear another interval, next.
  await page.getByRole("link", { name: /^Intervals/ }).click();
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await answers.first().click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await answers.last().click();
  await expect(page.getByText(/^Playing: /)).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();

  // The about page, with every card open, the picture included.
  await page.getByRole("link", { name: "About", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "How changes are made" }),
  ).toBeVisible();
  // Each card's title is a level-4 heading; nothing else on the page is.
  for (const heading of await page.getByRole("heading", { level: 4 }).all()) {
    await heading.click();
  }
  await expect(
    page.getByRole("img", { name: /^A loop of five steps/ }),
  ).toBeVisible();

  const events = await page.evaluate(
    () => (window as unknown as { cspViolations: string[] }).cspViolations,
  );
  expect([...violations, ...events]).toEqual([]);
});
