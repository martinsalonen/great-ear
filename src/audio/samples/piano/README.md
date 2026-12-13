# Piano samples

**Salamander Grand Piano** (Yamaha C5), by **Alexander Holm**, licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The licence allows sharing and adapting the recordings, as long as the author is credited. The app credits him in its footer, and this file does so in the repo.

Great Ear keeps the first 3.005 seconds of each MP3 from [Tone.js's Salamander collection](https://github.com/Tonejs/audio/tree/efd8296360f9526e379bfbe5c1698ff54d6a1d34/salamander/). The shorter files retain the same licence. The trim copies the original audio frames and updates the duration, seek table, padding and checksums. These are variable bitrate, joint stereo recordings at 44.1 kHz.

Tone.js plays the nearest recording for each note. With a recording every three semitones from C2 to C6, the most it needs to shift a note in that range is one semitone. Great Ear fades the sound before the cut. Played on its own, a file can end abruptly.

## Reproducing the trim

The originals are in Tone.js's repository. From this repository's root, these commands download them, make the trimmed files again and compare all 17, in a temporary directory. The script accepts only the originals listed below and runs separately from the build.

```sh
work=$(mktemp -d)
samples=src/audio/samples/piano
source=https://raw.githubusercontent.com/Tonejs/audio/efd8296360f9526e379bfbe5c1698ff54d6a1d34/salamander
mkdir "$work/originals"
for file in "$samples"/*.mp3; do
  curl -fsS -o "$work/originals/$(basename "$file")" "$source/$(basename "$file")"
done
node scripts/trim-piano.mjs "$work/originals" "$work/trimmed"
diff -r -x README.md "$samples" "$work/trimmed"
```

The originals' checksums:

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

## Bundled files

`src/audio/piano.ts` loads every `*.mp3` in this folder. Filenames use `s` for a sharp. Compare `sha256sum src/audio/samples/piano/*.mp3` with the table below.

| File      | Note | SHA-256                                                            |
| --------- | ---- | ------------------------------------------------------------------ |
| `C2.mp3`  | C2   | `713eb417c911806ed1a4709e9479ec0edb1e9a071558ef0e2c1b116fbefc83d9` |
| `Ds2.mp3` | D♯2  | `daca565111f45e80834c2b8ab869c890d5907fa9426d750643264991b8cda8c1` |
| `Fs2.mp3` | F♯2  | `482edf3f30ac841b8f94a4a5871190d69d9ddaff9a8092a3fb73cf3660bb2478` |
| `A2.mp3`  | A2   | `3256ba180c1b7e6beaa45d3fa9efa6ca678fb018c671b81a9f28596d0d82d5e3` |
| `C3.mp3`  | C3   | `b22dfb542d301e6b684ede95f15cb6b559eba1f40d209ffbcb134b8001280188` |
| `Ds3.mp3` | D♯3  | `d239e301ff0021ab2c02d4166396686b6ac31fe2e7c55c604e933fc107db4894` |
| `Fs3.mp3` | F♯3  | `6ddde5a1b8f3c4b26c54a04490ff23829ef9b7d10554c43c06feae3e38802384` |
| `A3.mp3`  | A3   | `2ed9ac5928c331ce414525dcb15defde0b2683b89de829ff2a728d9d9b62b453` |
| `C4.mp3`  | C4   | `fb72552005ce3fd6d2c1c3201c1312c4f072adb2a426543e1b42a148f11f4726` |
| `Ds4.mp3` | D♯4  | `741814937b3a6510091b50625a195f6211a0b0bacab1b51183f797a6588fe3c1` |
| `Fs4.mp3` | F♯4  | `063cd9f26ce1507d82e980a91491b460714ddc8187495f75318fcbee9a71c2cd` |
| `A4.mp3`  | A4   | `bed4c96cd6ed347b271088e53f81947f08bb77ebfe8acb1e0cc7bbd859c3564a` |
| `C5.mp3`  | C5   | `88b04c4ec6d4f0b60c7129ab763d18feaaa947b095568cb3d2c46814043b4688` |
| `Ds5.mp3` | D♯5  | `0870358d1a3a5f40922026a7d715fa1b3292d4b732a29bf0ce036aab222b84b9` |
| `Fs5.mp3` | F♯5  | `43c6d6320bcbbfa89e755b3ef1a8a88dd7e1a4ffc59f86995fa809fdda1ad015` |
| `A5.mp3`  | A5   | `54a5145ce90684e8e181f59964a57b1def9e64e3e212f0c36141918f566f69c2` |
| `C6.mp3`  | C6   | `86ad56939c3093063150b500714065d36a439dfd4603170bcb4b579cbac4838f` |
