# Piano samples

**Salamander Grand Piano** (Yamaha C5), by **Alexander Holm**, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The licence allows sharing and adapting the recordings, as long as the author is credited. The app credits him in its footer, and this file does so in the repo.

These files are the MP3 versions from Tone.js's sample collection: [`Tonejs/audio`](https://github.com/Tonejs/audio), folder `salamander/`, at commit `efd8296360f9526e379bfbe5c1698ff54d6a1d34`. They're unchanged, and byte-identical to the copies Tone.js publishes at `tonejs.github.io/audio/salamander/`.

| File      | Note | SHA-256                                                            |
| --------- | ---- | ------------------------------------------------------------------ |
| `C2.mp3`  | C2   | `7029a9e84f748433bc33d067ee13d37d0b866768f09ae6c7dac8e2e98e1e53ca` |
| `Ds2.mp3` | D♯2  | `a106cdec93aa4e767e36809fc9cdaa6b92453fb9f18d5fc28ac4eb0f9f239ecd` |
| `Fs2.mp3` | F♯2  | `dd34c708274eeba35da1fd99fc31ef904e390ff02f6864aefe8a13261f8a8327` |
| `A2.mp3`  | A2   | `20601d890f44a3c22499c7b61f52e571795df1fe5a01fac553dded7b6379e1d4` |
| `C3.mp3`  | C3   | `bb70dd921d81b3dda561c19b5c029292ae5a6fba1947e364bf274218ce19a9d1` |
| `Ds3.mp3` | D♯3  | `4fe73ea3f2c59a1dbfb35cff1d9d8a9e38cb12ef39a91a13083729544cdafed5` |
| `Fs3.mp3` | F♯3  | `960fefd90f56608b7edf958dadfeca893cff5744ab9034d61e419401fe45ce9c` |
| `A3.mp3`  | A3   | `8e108fe228e34e32f6b4e61efff732eec53058a9e6f05a8d8e719598b132c4f9` |
| `C4.mp3`  | C4   | `689eaa4c2fd7f29a2cc0e386eec462156d523a87d701269e5e2458e66056f4f6` |
| `Ds4.mp3` | D♯4  | `663e8bb3e2d0fa23a30526dcd7ab0e42609c193c07025647ef46badcf81ec211` |
| `Fs4.mp3` | F♯4  | `613652f5c96e35736ce6a46bc4ddb6ba1076d1fb16a35a4c22c14e67efdde57c` |
| `A4.mp3`  | A4   | `a62df24a2c84cea8d18c1fa8aca7c18c877ba2b76a00a591256fa74d3ce54ac3` |
| `C5.mp3`  | C5   | `2f5b0f7422063010fb379e684bfdf2daa3911dcd2251413d79fa2a53029fdc30` |
| `Ds5.mp3` | D♯5  | `bf71096e653ab7ceca3914b9fd44d8c27fe83c162564c5db34bd06b94eb14b8c` |
| `Fs5.mp3` | F♯5  | `ed2fdf543274ea72ddd4eb634a16356531a5f4040b2a60d34fb12a5c72cbf22f` |
| `A5.mp3`  | A5   | `9e5cee1fe9cf68b7193623d46a27c8956e572c1ff234ca0e11599b556050dec6` |
| `C6.mp3`  | C6   | `0d3232edd13ba69fd5caf4a295060ae0fd533b8a1433ae0a038644d70715c907` |

**Format:** MP3, 128 kbit/s, 44.1 kHz, joint stereo, about 1.3 MB in all. The shortest, `C6.mp3`, lasts about 1.75 s, longer than a 0.9 s note and its 0.4 s release.

**Range:** the original recordings are sampled every minor third. `Tone.Sampler` plays the notes in between by repitching the nearest sample, never more than 1.5 semitones. The quiz's notes run from C2 (the lowest tonic) to B5 (an octave above the highest tonic, B4), so these files cover C2 to C6.

**Adding more:** `src/audio/piano.ts` picks up every `*.mp3` in this folder, named by note with `s` for a sharp (`Ds4.mp3` is D♯4). Take the file from the same commit, check it matches Tone's published copy, and add its row here.

**Check them:** `sha256sum src/audio/samples/piano/*.mp3` must match the table.
