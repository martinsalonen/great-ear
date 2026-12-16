# Fonts for the browser tests

The app uses the device's own fonts, so how wide its text is depends on the machine. Layout tests measure to half a pixel, so they need the same fonts on every run. On Linux, `playwright.config.ts` points Chromium at [`fonts.conf`](fonts.conf), which adds the Roboto files in this folder to the machine's fonts. Roboto is Android's font and is in the app's font list, so Chromium draws text in it unless a font earlier in the list (`-apple-system`, `BlinkMacSystemFont`, `Segoe UI`) is installed, which Linux machines don't normally have. The tests then see text about as wide as on an Android phone. On macOS and Windows, Chromium doesn't use this file, and the tests render in the system's own fonts.

These files are only used by the tests. They're never part of the app.

## Where they come from

Roboto [v2.138](https://github.com/googlefonts/roboto/releases/tag/v2.138), `roboto-android.zip`, by Google, under the Apache License 2.0 in [`LICENSE`](LICENSE). Copied unmodified:

| File                 | SHA-256                                                            |
| -------------------- | ------------------------------------------------------------------ |
| `Roboto-Regular.ttf` | `797e35f7f5d6020a5c6ea13b42ecd668bcfb3bbc4baa0e74773527e5b6cb3174` |
| `Roboto-Medium.ttf`  | `7984aafeaf437899ce89b251d2875fc5048cb7d290152eac070239cca7ff726c` |
| `Roboto-Bold.ttf`    | `36f3709dea3e3ce3c6aedc058079e55980825f898f1e901d091c73c40de8bab1` |

Check them with `sha256sum e2e/fonts/*.ttf`.
