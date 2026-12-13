// Adapt only Great Ear's pinned Tone.js Salamander MP3s. No audio re-encoding.
// Usage: see src/audio/samples/piano/README.md for the original files and checksums.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const [input, output] = process.argv.slice(2);
assert(input && output, "Pass the input and new output directories.");
// Round three seconds up to the next whole decoded frame.
const sampleRate = 44100;
const encoderDelay = 576;
const decoderDelay = 529;
const frameSamples = 1152;
const frames = Math.ceil(
  (3 * sampleRate + encoderDelay + decoderDelay) / frameSamples,
);
const samples = frames * frameSamples - encoderDelay - decoderDelay;
const actualMs = Math.round((samples * 1000) / sampleRate);
const pins = readFileSync(
  new URL("../src/audio/samples/piano/README.md", import.meta.url),
  "utf8",
);
const names = readdirSync(input)
  .filter((n) => n.endsWith(".mp3"))
  .sort();
assert.equal(names.length, 17);

function crc(data) {
  let value = 0;
  for (const byte of data) {
    value ^= byte;
    for (let i = 0; i < 8; i++)
      value = (value >>> 1) ^ (value & 1 ? 0xa001 : 0);
  }
  return value;
}

function trim(file) {
  // All source files use an ID3v2.3 tag, an MPEG-1 Layer III Xing/LAME
  // header frame and joint stereo audio frames at 44.1 kHz.
  const start = file.indexOf("Xing") - 36;
  const xing = 36,
    lame = xing + 120;
  const header = Buffer.from(file.subarray(0, start));
  assert.equal(header.indexOf("TLEN"), 68);
  assert.match(header.subarray(79).toString(), /^\d{4,5}$/);
  header.write(String(actualMs).padStart(header.length - 79, "0"), 79);
  const bytes = file.subarray(start);
  assert.equal(bytes.readUInt32BE(xing + 4), 15);
  assert.equal(bytes.readUInt32BE(xing + 12), bytes.length);
  assert.equal(bytes.subarray(lame, lame + 9).toString(), "LAME3.99r");
  assert.equal(
    bytes.readUInt16BE(lame + 34),
    crc(bytes.subarray(0, lame + 34)),
  );
  // MPEG-1 Layer III bitrates in kbps, indexed by the top four bits
  // of the third header byte. Bit 1 adds a byte of frame padding.
  const offsets = [0];
  const rates = [
    0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
  ];
  for (let pos = 0; pos < bytes.length;) {
    assert.equal(bytes.readUInt16BE(pos), 0xfffb);
    const b = bytes[pos + 2],
      rate = rates[b >>> 4];
    assert(rate && (b & 12) === 0);
    pos += Math.floor((144000 * rate) / sampleRate) + ((b >> 1) & 1);
    offsets.push(pos);
  }
  assert.equal(offsets.at(-1), bytes.length);
  assert.equal(offsets.length - 2, bytes.readUInt32BE(xing + 8));
  assert.equal(bytes.readUInt16BE(lame + 32), crc(bytes.subarray(offsets[1])));
  const delay = bytes.readUIntBE(lame + 21, 3) >>> 12;
  assert.equal(delay, encoderDelay);
  // One extra frame supplies the padding after the last decoded sample.
  const count = frames + 1;
  assert(count < offsets.length - 2);
  const audio = Buffer.from(bytes.subarray(0, offsets[count + 1]));
  // Rebuild the Xing frame and byte counts and 100 seek positions.
  audio.writeUInt32BE(count, xing + 8);
  audio.writeUInt32BE(audio.length, xing + 12);
  for (let i = 0; i < 100; i++) {
    const pos = i === 0 ? 0 : offsets[1 + Math.floor((count * i) / 100)];
    audio[xing + 16 + i] = Math.min(
      255,
      Math.floor((256 * pos) / audio.length),
    );
  }
  // LAME packs delay and end padding into two 12-bit fields.
  const pad = count * frameSamples - delay - samples;
  audio.writeUIntBE((delay << 12) + pad, lame + 21, 3);
  audio.writeUInt32BE(audio.length, lame + 28);
  audio.writeUInt16BE(crc(audio.subarray(offsets[1])), lame + 32);
  audio.writeUInt16BE(crc(audio.subarray(0, lame + 34)), lame + 34);
  assert(
    audio
      .subarray(offsets[1])
      .equals(bytes.subarray(offsets[1], offsets[count + 1])),
  );
  return Buffer.concat([header, audio]);
}

const results = names.map((name) => {
  const original = readFileSync(join(input, name));
  const hash = createHash("sha256").update(original).digest("hex");
  assert(
    pins
      .split("\n")
      .some((row) => row.includes("`" + name + "`") && row.includes(hash)),
    name + " does not match the originals in the samples' README.",
  );
  return [name, trim(original)];
});
mkdirSync(output); // Refuse to overwrite any existing folder.
for (const [name, data] of results)
  writeFileSync(join(output, name), data, { flag: "wx" });
console.log(
  actualMs,
  "ms per sample,",
  results.reduce((n, [, d]) => n + d.length, 0),
  "bytes total",
);
