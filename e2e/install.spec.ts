import { expect, test } from "@playwright/test";

/** A PNG's width and height, from its header. */
function pngSize(png: Buffer): [number, number] {
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

test.describe("shared links", () => {
  test.use({ javaScriptEnabled: false });

  test("a crawler can find the banner without running the app", async ({
    page,
    request,
  }) => {
    await page.goto("/degrees");
    const meta = (key: string) =>
      page.locator(`meta[property="${key}"]`).getAttribute("content");
    expect(await meta("og:title")).toBe("Great Ear");
    expect(await meta("og:image:alt")).toBeTruthy();
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
    const image = new URL((await meta("og:image")) ?? "");
    expect(image.origin).toBe("https://greatear.app");
    // Fetch the proposed build's image without contacting the live site.
    const file = await request.get(image.pathname);
    expect(file.ok()).toBe(true);
    expect(file.headers()["content-type"]).toContain("image/png");
    expect(pngSize(await file.body())).toEqual([
      Number(await meta("og:image:width")),
      Number(await meta("og:image:height")),
    ]);
  });
});

test("can be installed: a manifest, with icons that load", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.json",
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/apple-touch-icon.png",
  );

  const response = await request.get("/manifest.json");
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as {
    name: string;
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string; sizes: string; type: string; purpose?: string }[];
  };
  expect(manifest).toMatchObject({
    name: "Great Ear",
    start_url: "/",
    scope: "/",
    // Opens as an app of its own: on iPhones, that keeps Safari's 7-day
    // clearing of saved data away (WebKit's Home Screen exemption).
    display: "standalone",
  });
  // Chrome needs a 192 and a 512; Android's round masks need a maskable one.
  expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  // Long-press the icon (right-click on a computer) for Intervals.
  expect(
    (manifest as unknown as { shortcuts: { name: string; url: string }[] })
      .shortcuts,
  ).toEqual([
    expect.objectContaining({ name: "Intervals", url: "/intervals" }),
  ]);

  for (const icon of [
    ...manifest.icons,
    { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  ]) {
    const file = await request.get(icon.src);
    expect(file.ok(), icon.src).toBe(true);
    expect(file.headers()["content-type"], icon.src).toContain(icon.type);
    if (icon.type === "image/png") {
      const [width, height] = pngSize(await file.body());
      expect(`${width}x${height}`, icon.src).toBe(icon.sizes);
    }
  }
});

test("the tab's icon follows light and dark mode", async ({ page }) => {
  await page.goto("/");
  const background = () =>
    page.evaluate(async () => {
      const image = new Image();
      image.src =
        document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.href ?? "";
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0, 32, 32);
      return [...(context?.getImageData(1, 1, 1, 1).data ?? [])];
    });
  await page.emulateMedia({ colorScheme: "light" });
  expect(await background()).toEqual([0xb6, 0xe7, 0xe6, 255]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  expect(await background()).toEqual([0x1d, 0x4c, 0x4c, 255]);
});

test("offers the browser's install button, and installs", async ({ page }) => {
  await page.goto("/");
  const tip = page.getByRole("complementary", { name: "Install the app" });
  // Headless Chromium never offers to install, so nothing shows yet.
  await expect(tip).toBeHidden();

  // What Chrome sends when the app can be installed, as a stand-in.
  await page.evaluate(() => {
    const offer = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(offer, {
      prompt: async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(offer);
  });
  await expect(tip).toBeVisible();
  await tip.getByRole("button", { name: "Install" }).click();
  await expect(tip).toBeHidden();
  expect(
    await page.evaluate(
      () => (window as unknown as { prompted: boolean }).prompted,
    ),
  ).toBe(true);
});

test.describe("on an iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    viewport: { width: 390, height: 844 },
  });

  test("explains Add to Home Screen, until dismissed", async ({ page }) => {
    await page.goto("/");
    const tip = page.getByRole("complementary", { name: "Install the app" });
    await expect(tip).toContainText("Add to Home Screen");
    // The page can't install by itself here, and says so.
    await expect(tip).toContainText("installs apps from its own menu");
    await tip.getByRole("button", { name: "Hide this tip" }).click();
    await expect(tip).toBeHidden();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Choose an exercise" }),
    ).toBeVisible();
    await expect(tip).toBeHidden();
  });
});
