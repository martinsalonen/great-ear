# Piano samples

**Salamander Grand Piano** (Yamaha C5), by **Alexander Holm**, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The licence allows sharing and adapting the recordings, as long as the author is credited. The app credits him in its footer, and this file does so in the repo.

These five files are the MP3 versions from Tone.js's sample collection: [`Tonejs/audio`](https://github.com/Tonejs/audio), folder `salamander/`, at commit `efd8296360f9526e379bfbe5c1698ff54d6a1d34`. They're unchanged.

| File      | Note | SHA-256                                                            |
| --------- | ---- | ------------------------------------------------------------------ |
| `C4.mp3`  | C4   | `689eaa4c2fd7f29a2cc0e386eec462156d523a87d701269e5e2458e66056f4f6` |
| `Ds4.mp3` | D♯4  | `663e8bb3e2d0fa23a30526dcd7ab0e42609c193c07025647ef46badcf81ec211` |
| `Fs4.mp3` | F♯4  | `613652f5c96e35736ce6a46bc4ddb6ba1076d1fb16a35a4c22c14e67efdde57c` |
| `A4.mp3`  | A4   | `a62df24a2c84cea8d18c1fa8aca7c18c877ba2b76a00a591256fa74d3ce54ac3` |
| `C5.mp3`  | C5   | `2f5b0f7422063010fb379e684bfdf2daa3911dcd2251413d79fa2a53029fdc30` |

**Format:** MP3, 128 kbit/s, 44.1 kHz, stereo. The original recordings are sampled every minor third. `Tone.Sampler` plays the notes in between by repitching the nearest sample, so five files cover C4 to C5.

**Check them:** `sha256sum src/audio/samples/piano/*.mp3` must match the table.
