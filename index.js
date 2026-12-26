import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { WavWriter } from "./wav.js";

export function answerXml(publicUrl, token) {
  const streamUrl = `${publicUrl.replace(/^http/, "ws")}/stream?token=${encodeURIComponent(token)}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-l16;rate=8000" statusCallbackUrl="${publicUrl}/webhook">${streamUrl}</Stream>
</Response>`;
}

export function startServer({ publicUrl, port = 3000, token = randomUUID(), dataDir = "." }) {
  const recordingsDir = join(dataDir, "recordings");
  const eventLog = join(dataDir, "webhook-events.log");
  mkdirSync(recordingsDir, { recursive: true });

  return Bun.serve({
    port,

    async fetch(req, server) {
      const url = new URL(req.url);

      // Answer URL. Vobiz uses POST unless the application is set to GET.
      if (url.pathname === "/" && (req.method === "POST" || req.method === "GET")) {
        return new Response(answerXml(publicUrl, token), {
          headers: { "Content-Type": "application/xml" },
        });
      }

      if (url.pathname === "/stream") {
        if (url.searchParams.get("token") !== token) {
          return new Response("Unauthorized", { status: 401 });
        }
        if (server.upgrade(req, { data: { wav: null } })) return;
        return new Response("Expected a WebSocket", { status: 426 });
      }

      // Status callbacks arrive as form fields.
      if (url.pathname === "/webhook" && req.method === "POST") {
        const event = Object.fromEntries(new URLSearchParams(await req.text()));
        await appendFile(eventLog, `${JSON.stringify({ receivedAt: new Date().toISOString(), ...event })}\n`);
        console.log("Status callback:", event.Event ?? "unknown");
        return new Response("OK");
      }

      return new Response("Not found", { status: 404 });
    },

    websocket: {
      message(ws, raw) {
        let message;
        try {
          message = JSON.parse(raw);
        } catch {
          console.warn("Ignored a message that isn't JSON");
          return;
        }

        if (message.event === "start" && !ws.data.wav) {
          const { callId, mediaFormat } = message.start;
          const time = new Date().toISOString().replace(/[:.]/g, "-");
          // The random part keeps calls that start together in separate files.
          const path = join(recordingsDir, `call-${time}-${randomUUID().slice(0, 8)}.wav`);
          try {
            ws.data.wav = new WavWriter(path, mediaFormat);
          } catch (error) {
            console.error("Can't record this call:", error.message);
            ws.close(1011, "Can't record this call");
            return;
          }
          console.log(`Stream started: call ${callId}, ${mediaFormat.encoding} at ${mediaFormat.sampleRate} Hz`);
        } else if (message.event === "media" && ws.data.wav) {
          const audio = Buffer.from(message.media.payload, "base64");
          ws.data.wav.write(audio);
          // To build an agent, pass `audio` to your speech-to-text service here.
        }
      },

      // Vobiz doesn't send a stop message. The socket closing is the end of the stream.
      close(ws) {
        const { wav } = ws.data;
        if (!wav) return;
        wav.close();
        console.log(`WAV recording saved: ${wav.path} (${wav.seconds.toFixed(1)} s)`);
      },
    },
  });
}

if (import.meta.main) {
  const publicUrl = process.env.PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (!publicUrl?.startsWith("https://")) {
    console.error("Set PUBLIC_URL in .env to the public HTTPS address of this server.");
    process.exit(1);
  }
  const server = startServer({
    publicUrl,
    port: Number(process.env.PORT || 3000),
    token: process.env.STREAM_TOKEN || undefined,
  });
  console.log(`Listening on port ${server.port}`);
  console.log(`Answer URL: ${publicUrl}/`);
}
