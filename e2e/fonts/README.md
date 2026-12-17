# Fonts for the browser tests

Great Ear uses the device's own fonts. DejaVu Sans is wide enough to expose extra line breaks that moved the answers on narrow phones (#43).

On Linux, including CI, `playwright.config.ts` points Chromium at [fonts.conf](fonts.conf). It offers only the two fonts here, so a narrower system font cannot hide a layout problem. To try the machine's usual fonts, run `FONTCONFIG_FILE=/etc/fonts/fonts.conf npm run e2e`. On macOS and Windows, Chromium uses the system's own fonts.

These files are only used by the tests. They're never part of the app.

## Where they come from

[DejaVu Sans](https://dejavu-fonts.github.io/) 2.37, copied unmodified from `/usr/share/fonts/truetype/dejavu/` in Ubuntu's `fonts-dejavu-core` package, version `2.37-8build1`. The [licence](LICENSE) is from the fonts' embedded licence text.

| File                  | SHA-256                                                            |
| --------------------- | ------------------------------------------------------------------ |
| `DejaVuSans.ttf`      | `b4c632e3cdf9acc7f28758fb5a323c8524d7fc6660d46904d9b6cbe2809c419c` |
| `DejaVuSans-Bold.ttf` | `e1d733afbbfce842a1b43dced0c9885a76a4e67290dc7e690c4e9b76ebfc7d23` |

Check them with `sha256sum e2e/fonts/*.ttf`.
