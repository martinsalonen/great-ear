import { expect, test, type Response } from "@playwright/test";

test("plays a question, takes an answer and counts it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Every piano sample the app fetches must load from the app itself.
  const samples: Response[] = [];
  page.on("response", (response) => {
    if (response.url().endsWith(".mp3")) samples.push(response);
  });

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(answers).toHaveCount(7);
  await expect(answers.first()).toBeDisabled();

  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.getByRole("button", { name: "Replay" })).toBeVisible();
  await expect(answers.first()).toBeEnabled();

  expect(samples).toHaveLength(5);
  for (const response of samples) {
    expect(response.status(), response.url()).toBe(200);
    expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
  }

  // The question is random, so either feedback is fine; the unit tests
  // cover which one is right.
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  await expect(page.getByText(/^(Correct|Not quite):/)).toBeVisible();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  await page.getByRole("button", { name: "Next" }).click();
  await expect(answers.first()).toBeEnabled();
  await answers.first().click();
  await expect(page.getByTestId("totals")).toHaveText(/^2 answered,/);

  expect(errors).toEqual([]);
});

test("asks descending intervals and counts them apart", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/#/intervals");
  const answers = page
    .getByRole("group", { name: "Answers" })
    .getByRole("button");
  await expect(page.getByRole("radio", { name: "Ascending" })).toBeChecked();

  await page.getByRole("radio", { name: "Descending" }).check();
  await expect(page.getByText("then down to C")).toBeVisible();
  await expect(answers.first()).toBeDisabled();

  await page.getByRole("button", { name: "Play" }).click();
  await expect(answers.first()).toBeEnabled();
  await page.getByRole("button", { name: "Perfect 5th" }).click();
  // Either way, the feedback names the direction and the notes going down.
  await expect(
    page.getByText(/^(Correct|Not quite).*, descending \(\S+ → C\)/),
  ).toBeVisible();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  // The answer is counted in one row, in the Descending column only.
  const counted = page
    .getByRole("table")
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: /of 1 \(/ }) });
  await expect(counted).toHaveCount(1);
  const ascending = counted.getByRole("cell").nth(0);
  const descending = counted.getByRole("cell").nth(1);
  await expect(ascending).toHaveText("–");
  await expect(descending).toHaveText(/^[01] of 1 \((0|100)%\)$/);

  // Back to ascending: the descending question is replaced by a new one,
  // which has to be played before it can be answered.
  await page.getByRole("radio", { name: "Ascending" }).check();
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden();
  await expect(answers.first()).toBeDisabled();
  await expect(page.getByTestId("totals")).toHaveText(/^1 answered,/);

  expect(errors).toEqual([]);
});
