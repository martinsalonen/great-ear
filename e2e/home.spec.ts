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
