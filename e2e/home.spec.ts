import { expect, test } from "@playwright/test";

test("lists the exercises and opens the interval quiz", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  const exercises = page
    .getByRole("region", { name: "Exercises" })
    .getByRole("listitem");
  await expect(exercises).toHaveCount(4);
  await expect(page.getByText("Coming soon")).toHaveCount(3);
  // Only the finished exercise is a link.
  await expect(
    page.getByRole("region", { name: "Exercises" }).getByRole("link"),
  ).toHaveCount(1);

  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page).toHaveURL(/#\/intervals$/);
  await expect(page).toHaveTitle("Intervals · Ear Trainer");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  await page.getByRole("link", { name: "← All exercises" }).click();
  await expect(page).toHaveTitle("Ear Trainer");
  await expect(exercises).toHaveCount(4);

  // The browser's back button returns to the quiz.
  await page.goBack();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();

  expect(errors).toEqual([]);
});

test("shows the home page for an unknown link", async ({ page }) => {
  await page.goto("/#/no-such-page");
  await expect(page.getByRole("heading", { name: "Exercises" })).toBeVisible();
});

test("shows which build is running, next to the app's name", async ({
  page,
}) => {
  // What production serves (see the Dockerfile and deploy/deploy.sh).
  await page.route("**/version.json", (route) =>
    route.fulfill({
      json: {
        commit: "e61a10e5f9d9e5c5c3a15e63b9a14b606aaef58d",
        built: "2026-11-08T21:53:02Z",
      },
    }),
  );
  await page.route("**/release.json", (route) =>
    route.fulfill({ json: { release: "v0.5.0", environment: "production" } }),
  );

  await page.goto("/");
  const build = page.getByText("v0.5.0 · built 8 Nov 2026");
  await expect(build).toBeVisible();
  await expect(build).toHaveText(
    "v0.5.0 · built 8 Nov 2026 · by Martin & Claude",
  );

  await page.getByRole("link", { name: /^Intervals/ }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await expect(build).toBeVisible();
});

test("says it's a development build without those files", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Development build")).toBeVisible();
});
