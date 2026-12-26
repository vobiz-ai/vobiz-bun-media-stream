import { closeSync, openSync, writeSync } from "node:fs";

const HEADER_BYTES = 44;

// WAV format codes and sample sizes for the two encodings Vobiz can send.
const FORMATS = {
  "audio/x-l16": { code: 1, bytesPerSample: 2 },
  "audio/x-mulaw": { code: 7, bytesPerSample: 1 },
};

function header({ code, bytesPerSample }, sampleRate, dataBytes) {
  const h = Buffer.alloc(HEADER_BYTES);
  h.write("RIFF", 0);
  h.writeUInt32LE(HEADER_BYTES - 8 + dataBytes, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(code, 20);
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * bytesPerSample, 28);
  h.writeUInt16LE(bytesPerSample, 32);
  h.writeUInt16LE(bytesPerSample * 8, 34);
  h.write("data", 36);
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

// Writes audio to disk as it arrives, so long calls don't fill up memory.
export class WavWriter {
  constructor(path, { encoding, sampleRate }) {
    this.format = FORMATS[encoding];
    if (!this.format) throw new Error(`Unsupported encoding: ${encoding}`);
    this.path = path;
    this.sampleRate = sampleRate;
    this.dataBytes = 0;
    this.file = openSync(path, "wx");
    writeSync(this.file, header(this.format, sampleRate, 0));
  }

  write(audio) {
    writeSync(this.file, audio);
    this.dataBytes += audio.length;
  }

  // The header holds the audio length, which is only known at the end.
  close() {
    writeSync(this.file, header(this.format, this.sampleRate, this.dataBytes), 0, HEADER_BYTES, 0);
    closeSync(this.file);
  }

  get seconds() {
    return this.dataBytes / (this.sampleRate * this.format.bytesPerSample);
  }
}
