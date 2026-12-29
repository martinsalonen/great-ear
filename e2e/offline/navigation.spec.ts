import {
  expect,
  label,
  navigateDuringUpdate,
  openUntilReady,
  practise,
  test,
} from "./site";

test("Melodies plays a round from the saved copy", async ({
  page,
  site,
  context,
}) => {
  await openUntilReady(page);
  await page.close();
  site.goOffline();
  const exercise = await context.newPage();
  await exercise.goto("/");
  await exercise.getByRole("link", { name: /^Melodies/ }).click();
  await exercise.reload();
  await expect(exercise).toHaveURL("/melodies");
  await exercise.getByRole("button", { name: "Play", exact: true }).click();
  const answer = exercise.getByRole("button", { name: "2 re", exact: true });
  await expect(answer).toBeEnabled({ timeout: 18000 });
  for (let n = 0; n < 3; n++) await answer.click();
  await exercise.getByRole("button", { name: "Your stats" }).click();
  await expect(exercise.getByTestId("totals")).toContainText(
    /Notes right · \d of 3/,
  );
  await exercise.getByRole("button", { name: "Done" }).click();
  await expect(exercise.getByRole("button", { name: "Next" })).toBeEnabled();
});

for (const build of ["v1", "staging"] as const) {
  test(`${build} opens offline from the installed app and its shortcut`, async ({
    page,
    site,
    context,
  }) => {
    site.build = build;
    await openUntilReady(page);
    const { start_url, shortcuts } = await page
      .locator('link[rel="manifest"]')
      .evaluate(async (link: HTMLLinkElement) =>
        (await fetch(link.href)).json(),
      );
    expect(start_url).toBe("/");
    expect(shortcuts[0].url).toBe("/intervals");
    await page.close();
    site.goOffline();

    const home = await context.newPage();
    await home.goto(start_url);
    await expect(
      home.getByRole("heading", { name: "Choose an exercise" }),
    ).toBeVisible();
    await home.close();

    const exercise = await context.newPage();
    await exercise.goto(shortcuts[0].url);
    await expect(exercise.getByRole("button", { name: "Play" })).toBeVisible();
    await exercise.reload();
    await expect(exercise).toHaveURL("/intervals");
    await practise(exercise);
  });
}

test("an old shortcut opens and refreshes offline at the new address", async ({
  page,
  site,
  context,
}) => {
  await openUntilReady(page);
  await page.close();
  site.goOffline();
  const exercise = await context.newPage();
  await exercise.goto("/?source=test#/intervals");
  await expect(exercise).toHaveURL("/intervals?source=test");
  await exercise.reload();
  await expect(exercise).toHaveURL("/intervals?source=test");
  await expect(label(exercise)).toContainText("v1.0.0");
  await practise(exercise);
});

test("offline links from an older app can have a path and a fragment", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  site.goOffline();
  await page.goto("/intervals/?source=test");
  await expect(page).toHaveURL("/intervals?source=test");
  await page.goto("/intervals?source=test#/chords");
  await expect(page).toHaveURL("/chords?source=test");
  await expect(page).toHaveTitle("Chords · Great Ear");
  await page.reload();
  await expect(page).toHaveTitle("Chords · Great Ear");
});

test("a saved copy leaves unknown pages and missing assets to the site", async ({
  page,
  site,
}) => {
  await openUntilReady(page);
  for (const path of ["/no-such-page", "/assets/missing.js"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    expect(site.requests).toContain(path);
  }
});

// CI uses the normal pair of builds. HASH_BUILD_DIR lets the same test
// start with the actual old app, including its original worker and links.
for (const method of ["close", "Update"] as const) {
  test(`upgrade from an old bookmark via ${method} opens both addresses offline`, async ({
    page,
    context,
    site,
  }) => {
    if (process.env.HASH_BUILD_DIR) site.build = "hash";
    await openUntilReady(page);
    if (site.build === "hash") await expect(page).toHaveURL("/#/about");
    await page.getByRole("link", { name: "All exercises" }).click();
    site.build = "v2";
    await page.reload();
    const update = page.getByRole("button", { name: "Update", exact: true });
    await expect(update).toBeVisible({ timeout: 15000 });
    site.goOffline();

    if (method === "Update") {
      await page.getByRole("link", { name: /^Intervals/ }).click();
      await page.goBack();
      await update.click();
      await navigateDuringUpdate(page, "Forward");
      await expect(label(page)).toContainText("v2.0.0");
      await expect(page).toHaveURL("/intervals");
    }
    await page.close();

    for (const address of ["/#/intervals", "/intervals"]) {
      const exercise = await context.newPage();
      await exercise.goto(address);
      await expect(label(exercise)).toContainText("v2.0.0");
      await expect(exercise).toHaveURL("/intervals");
      await exercise.reload();
      await practise(exercise);
      await exercise.close();
    }
  });
}
