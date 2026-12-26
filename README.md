# Bun media stream server

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Bun 1.4+](https://img.shields.io/badge/Bun-1.4%2B-14151A.svg)](https://bun.sh)
[![Vobiz docs](https://img.shields.io/badge/Vobiz-docs-E83C00.svg)](https://www.vobiz.ai/docs/examples/vobiz-bun-media-stream)

Receive live call audio from Vobiz over a WebSocket and save each call as a WAV file. Start here before you add your own speech-to-text, LLM and text-to-speech.

**Built with:** JavaScript, Bun, VobizXML `<Stream>`. No other dependencies.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/how-it-works-dark.svg">
  <img src="./assets/how-it-works-light.svg" alt="Vobiz fetches the Bun server's answer XML, opens a WebSocket to /stream and sends the call audio, which the server writes to a WAV file.">
</picture>

1. A caller dials your number.
2. The phone network delivers the call to Vobiz.
3. Vobiz requests your Answer URL, opens a WebSocket to `/stream`, and sends the caller's audio about every 20 ms.
4. Your server returns the `<Stream>` XML, then writes the audio to a WAV file until the WebSocket closes.

## Before you start

- [Bun](https://bun.sh) 1.4 or newer.
- A Vobiz account with a phone number (DID).
- A public HTTPS address for your server. Locally, use a tunnel such as [ngrok](https://ngrok.com).

## Run it

### 1. Clone the repo

```bash
git clone https://github.com/vobiz-ai/vobiz-bun-media-stream.git
cd vobiz-bun-media-stream
```

There are no packages to install.

### 2. Start a tunnel

In a second terminal:

```bash
ngrok http 3000
```

Copy the `https://` address it shows.

### 3. Configure

```bash
cp .env.example .env
```

Set `PUBLIC_URL` in `.env` to your tunnel address.

### 4. Start the server

```bash
bun start
```

The server prints its **Answer URL**.

### 5. In the Vobiz console: point your number at the server

Create a [voice application](https://www.vobiz.ai/docs/platform/voice/applications) with the printed **Answer URL**, then attach your number to it.

### 6. Test it

Call your number, talk for a few seconds, and hang up. The server prints:

```text
Stream started: call <call UUID>, audio/x-l16 at 8000 Hz
WAV recording saved: recordings/call-<time>-<id>.wav (6.2 s)
```

Play the file to hear the caller's side of the call. You won't hear anything on the phone, because this example only listens.

## Configuration

| Variable | Required | Default | Description |
|---|---|---|---|
| `PUBLIC_URL` | Yes | | Public HTTPS address of this server, without a path. |
| `PORT` | No | `3000` | Port the server listens on. |
| `STREAM_TOKEN` | No | Random at each start | Secret in the stream URL. Connections without it are refused. Set your own if you run more than one copy of the server. |

## Endpoints

| Method | Path | Description |
|---|---|---|
| POST, GET | `/` | Answer URL. Returns the `<Stream>` XML. |
| WebSocket | `/stream` | Receives the `start` and `media` messages and writes the WAV file. |
| POST | `/webhook` | Receives stream status callbacks and adds each one to `webhook-events.log`. |

## Turn it into an agent

In `index.js`, the `media` branch has the caller's audio in `audio`. Send it to your speech-to-text service, then reply on the same WebSocket:

- [`playAudio`](https://www.vobiz.ai/docs/xml/stream/play-audio) plays audio to the caller.
- [`checkpoint`](https://www.vobiz.ai/docs/xml/stream/checkpoint-event) tells you when that audio has finished playing.
- [`clearAudio`](https://www.vobiz.ai/docs/xml/stream/clear-audio) stops playback when the caller interrupts.

To receive μ-law or 16 kHz audio instead, change `contentType` in `answerXml()`. The WAV writer handles all the [formats Vobiz can send](https://www.vobiz.ai/docs/xml/stream/audio-formats).

## Run the tests

```bash
bun test
```

The tests send the server the same messages Vobiz sends, so you don't need an account or a call.

## Troubleshooting

| Problem | Likely cause | Fix |
|---|---|---|
| `Set PUBLIC_URL in .env…` at startup | `PUBLIC_URL` is empty or doesn't start with `https://` | Set it to your tunnel's `https://` address. |
| The server prints nothing when you call | The Answer URL is out of date, or the number isn't attached to the application | Copy the printed Answer URL into the application again. A free ngrok address can change when you restart it. |
| The call connects but no `Stream started` line appears | The WebSocket was refused or can't be reached | Check that `PUBLIC_URL` matches the running tunnel. With more than one copy of the server, set the same `STREAM_TOKEN` on each. |
| The recording is silent | The caller's microphone was muted | Call again and speak. Only the caller's side is recorded. |
| `Failed to start server. Is port 3000 in use?` | Another program is using the port | Set `PORT` in `.env` and start ngrok on the same port. |

## Before you go to production

- **Get consent to record.** This example saves every call. Tell callers, and follow the rules that apply to you.
- **Protect the files.** `recordings/` and `webhook-events.log` hold call audio and phone numbers. Limit who can read them, and delete them when you no longer need them.
- **Check that requests come from Vobiz.** `/` and `/webhook` accept any request, and `/` returns the stream token. [Validate the callback signature](https://www.vobiz.ai/docs/concepts/validating-callbacks), or [allow only Vobiz IP addresses](https://www.vobiz.ai/docs/concepts/ip-whitelisting).
- **Set a time limit.** Add `streamTimeout` to `<Stream>`, or a stream can stay open for up to 24 hours.

## Learn more

- [This example in the Vobiz docs](https://www.vobiz.ai/docs/examples/vobiz-bun-media-stream)
- [Stream XML element](https://www.vobiz.ai/docs/xml/stream)
- [Stream events](https://www.vobiz.ai/docs/xml/stream/stream-events)

## Support

- **A problem with this example:** [open an issue](https://github.com/vobiz-ai/vobiz-bun-media-stream/issues).
- **Your account, your numbers or a live call:** in the [Vobiz Console](https://console.vobiz.ai), click **Support** > **Submit a Ticket**. Include the call UUID and the time of the call. Never share your Auth Token.
- **Platform status:** [status.vobiz.ai](https://status.vobiz.ai)

## License

[MIT](./LICENSE) © Vobiz
