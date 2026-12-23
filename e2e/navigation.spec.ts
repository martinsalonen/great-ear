import { expect, test } from "@playwright/test";

for (const [path, title] of [
  ["/intervals", "Intervals"],
  ["/degrees", "Scale degrees"],
  ["/chords", "Chords"],
  ["/progressions", "Chord progressions"],
  ["/melodies", "Melodies"],
  ["/musical-memory", "Musical memory"],
  ["/about", "About"],
  ["/changes", "What's new"],
] as const) {
  test(`${path} opens from home, a copied link and a refresh`, async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.locator(`a[href="${path}"]`).click();
    await expect(page).toHaveURL(path);
    await expect(page).toHaveTitle(`${title} · Great Ear`);

    const tab = await context.newPage();
    await tab.goto(page.url());
    await expect(tab).toHaveTitle(`${title} · Great Ear`);
    await tab.reload();
    await expect(tab).toHaveURL(path);
    await expect(tab).toHaveTitle(`${title} · Great Ear`);

    await tab.goto(path + "/?source=test");
    await expect(tab).toHaveURL(path + "?source=test");
    await expect(tab).toHaveTitle(`${title} · Great Ear`);
  });
}

test("an old bookmark replaces its history entry and keeps the query", async ({
  page,
}) => {
  await page.goto("/about");
  await page.goto("/?source=test#/intervals/");
  await expect(page).toHaveURL("/intervals?source=test");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/about");
  await expect(page).toHaveTitle("About · Great Ear");
  await page.goForward();
  await expect(page).toHaveURL("/intervals?source=test");
  await expect(page).toHaveTitle("Intervals · Great Ear");
});

test("old links also work from an open start page", async ({ page }) => {
  await page.goto("/#/");
  await expect(page).toHaveURL("/");
  await page.goto("/#/chords");
  await expect(page).toHaveURL("/chords");
  await page.getByRole("link", { name: "About", exact: true }).click();
  await page.goBack();
  await expect(page).toHaveTitle("Chords · Great Ear");
  await page.goBack();
  await expect(page).toHaveTitle("Great Ear");
  await page.goForward();
  await expect(page).toHaveTitle("Chords · Great Ear");
});

test("opening a link in a new tab leaves the start page in place", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const opened = context.waitForEvent("page");
  await page
    .getByRole("link", { name: /^Intervals/ })
    .click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveTitle("Intervals · Great Ear");
  await expect(page).toHaveURL("/");
  await expect(page).toHaveTitle("Great Ear");
});

test("unknown paths and missing files return 404", async ({ request }) => {
  for (const path of [
    "/no-such-page",
    "/intervals/missing",
    "/assets/missing.js",
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});
