import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startServer } from "./index.js";

let server, dir, http, ws;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "bun-stream-"));
  server = startServer({ publicUrl: "https://example.com", port: 0, token: "test-token", dataDir: dir });
  http = `http://localhost:${server.port}`;
  ws = `ws://localhost:${server.port}/stream`;
});

afterAll(() => {
  server.stop(true);
  rmSync(dir, { recursive: true, force: true });
});

const recordings = () => readdirSync(join(dir, "recordings"));

// Sends the messages Vobiz sends during a call, then hangs up.
async function call(mediaFormat, frames) {
  const before = new Set(recordings());
  const socket = new WebSocket(`${ws}?token=test-token`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  socket.send(JSON.stringify({ sequenceNumber: 0, event: "start", start: { callId: "test-call", streamId: "test-stream", tracks: ["inbound"], mediaFormat } }));
  frames.forEach((frame, i) =>
    socket.send(JSON.stringify({ sequenceNumber: i + 1, streamId: "test-stream", event: "media", media: { track: "inbound", chunk: i + 1, payload: frame.toString("base64") } })),
  );
  const closed = new Promise((resolve) => { socket.onclose = resolve; });
  socket.close();
  await closed;
  await Bun.sleep(100);
  const name = recordings().find((file) => !before.has(file));
  return name && readFileSync(join(dir, "recordings", name));
}

test.each(["GET", "POST"])("answers %s / with Stream XML", async (method) => {
  const res = await fetch(http, { method });
  const xml = await res.text();
  expect(res.headers.get("content-type")).toBe("application/xml");
  expect(xml).toContain(">wss://example.com/stream?token=test-token</Stream>");
  expect(xml).toContain('statusCallbackUrl="https://example.com/webhook"');
});

test("rejects a stream with the wrong token", async () => {
  expect((await fetch(`${http}/stream?token=wrong`)).status).toBe(401);
  expect((await fetch(`${http}/stream`)).status).toBe(401);
});

test("saves L16 audio as a WAV file", async () => {
  const frames = Array.from({ length: 50 }, (_, i) => Buffer.alloc(320, i));
  const wav = await call({ encoding: "audio/x-l16", sampleRate: 8000 }, frames);
  expect(wav.toString("latin1", 0, 4)).toBe("RIFF");
  expect(wav.readUInt32LE(4)).toBe(wav.length - 8);
  expect(wav.readUInt16LE(20)).toBe(1);
  expect(wav.readUInt32LE(24)).toBe(8000);
  expect(wav.readUInt32LE(40)).toBe(50 * 320);
  expect(wav.subarray(44).equals(Buffer.concat(frames))).toBe(true);
});

test("saves mu-law audio as a WAV file", async () => {
  const wav = await call({ encoding: "audio/x-mulaw", sampleRate: 8000 }, [Buffer.alloc(160, 0xff)]);
  expect(wav.readUInt16LE(20)).toBe(7);
  expect(wav.readUInt32LE(40)).toBe(160);
});

test("keeps calls that start together in separate files", async () => {
  const before = recordings().length;
  const format = { encoding: "audio/x-l16", sampleRate: 16000 };
  await Promise.all([1, 2, 3].map((n) => call(format, [Buffer.alloc(640, n)])));
  expect(recordings().length).toBe(before + 3);
});

test("ignores bad messages and unsupported formats without crashing", async () => {
  const socket = new WebSocket(`${ws}?token=test-token`);
  await new Promise((resolve) => { socket.onopen = resolve; });
  socket.send("not json");
  socket.close();
  expect(await call({ encoding: "audio/unknown", sampleRate: 8000 }, [])).toBeUndefined();
  expect((await fetch(http)).status).toBe(200);
});

test("logs status callbacks", async () => {
  const body = new URLSearchParams({ Event: "StartStream", CallUUID: "test-call" });
  expect((await fetch(`${http}/webhook`, { method: "POST", body })).status).toBe(200);
  const line = JSON.parse(readFileSync(join(dir, "webhook-events.log"), "utf8").trim());
  expect(line).toMatchObject({ Event: "StartStream", CallUUID: "test-call" });
});
