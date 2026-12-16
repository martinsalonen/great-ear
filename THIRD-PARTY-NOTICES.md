# Third-party notices

Great Ear's own code is under the GNU Affero General Public License, version 3 only, in [`LICENSE`](LICENSE). These parts are not, or come with their own notice.

## The piano samples

The audio files in [`src/audio/samples/piano/`](src/audio/samples/piano/) are separate files with their own licence, not covered by the AGPL. Great Ear shortened the recordings from [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/efd8296360f9526e379bfbe5c1698ff54d6a1d34/salamander/) by Alexander Holm, licensed under the [Creative Commons Attribution 3.0 Unported licence (CC BY 3.0)](https://creativecommons.org/licenses/by/3.0/).

You may share and adapt them if you credit the author. The app credits him in its footer. Where the files come from, and their checksums, are in [`src/audio/samples/piano/README.md`](src/audio/samples/piano/README.md).

## Roboto, for the browser tests

The font files in [`e2e/fonts/`](e2e/fonts/) are Roboto by Google, under the [Apache License 2.0](e2e/fonts/LICENSE). They're provided for the browser tests on Linux, so that text measures the same from one run to the next. They're not part of the app. Where they come from, and their checksums, are in [`e2e/fonts/README.md`](e2e/fonts/README.md).

## The GitHub mark

The GitHub mark in [`src/ui/GitHubMark.tsx`](src/ui/GitHubMark.tsx) is from [Octicons](https://github.com/primer/octicons), copied unmodified, under this licence:

```
MIT License

Copyright (c) 2026 GitHub Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

GitHub's logo guidelines also apply to the mark: it may be used to link to GitHub, as here, but not changed or used as the app's own logo.

## The bundled libraries

The built app contains React, Tone.js, Tonal and the libraries they depend on. The build lists each one with its licence and notice in `THIRD-PARTY-LIBRARIES.txt`, next to this file in the built app.

`@tonaljs/progression` is part of Tonal and under the same MIT licence, but its package leaves out the text. This is Tonal's:

```
The MIT License (MIT)

Copyright (c) 2015 danigb

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
