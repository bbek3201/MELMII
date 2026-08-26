import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import type { TtsParams, TtsProvider, TtsResult } from "./types";

/**
 * Produces no audio. The mobile client interprets `audioBase64: null` as
 * "use the on-device text-to-speech engine instead". Only selected via
 * `TTS_PROVIDER=mock` (e.g. for deterministic testing) — EdgeTtsProvider
 * below is the actual zero-setup default.
 */
class MockTtsProvider implements TtsProvider {
  name = "mock";
  async synthesize(_: TtsParams): Promise<TtsResult> {
    return { audioBase64: null, mimeType: "audio/mpeg" };
  }
}

function escapeSsml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Azure AI Speech (Cognitive Services) text-to-speech. Chosen over Google
 * Cloud TTS because Google Cloud TTS does not support Mongolian at all —
 * "mn-MN" isn't in its supported language list. Azure has dedicated
 * Mongolian neural voices ("mn-MN-YesuiNeural", "mn-MN-BataaNeural") and a
 * genuinely free tier (500,000 characters/month on the F0 pricing tier),
 * which is why it's the default real provider here.
 *
 * Swap in another Mongolian TTS vendor later by adding a class that
 * implements TtsProvider and wiring it into getTtsProvider() below — no
 * call sites need to change.
 */
class AzureTtsProvider implements TtsProvider {
  name = "azure";
  constructor(
    private apiKey: string,
    private region: string,
    private voice: string = process.env.AZURE_SPEECH_VOICE || "mn-MN-YesuiNeural"
  ) {}

  async synthesize({ text, language = "mn-MN" }: TtsParams): Promise<TtsResult> {
    const ssml = `<speak version="1.0" xml:lang="${language}"><voice xml:lang="${language}" name="${this.voice}">${escapeSsml(
      text
    )}</voice></speak>`;

    const res = await fetch(
      `https://${this.region}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": this.apiKey,
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "audio-16khz-64kbitrate-mono-mp3",
          "User-Agent": "melmii",
        },
        body: ssml,
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Azure TTS request failed (${res.status}): ${body}`);
    }

    const audioBase64 = Buffer.from(await res.arrayBuffer()).toString("base64");
    return { audioBase64, mimeType: "audio/mpeg" };
  }
}

/**
 * Uses Microsoft Edge's free "Read Aloud" feature — the same one built into
 * the Edge browser — via the reverse-engineered but widely used `msedge-tts`
 * npm package. It draws from the exact same Azure neural voice catalog as
 * AzureTtsProvider above (confirmed: `mn-MN-YesuiNeural` and
 * `mn-MN-BataaNeural` are both listed and GA), but needs **no API key or
 * account signup at all** — it's the zero-setup default.
 *
 * Caveat: this talks to an undocumented Microsoft endpoint that Edge's
 * Read Aloud feature happens to use, not an officially supported public
 * API. It could change or start blocking non-Edge traffic without notice.
 * That's fine here because the failure mode is graceful: if this throws,
 * /api/speak returns an error and the mobile client (app/src/services/tts.ts)
 * already falls back to on-device speech automatically. For a guaranteed,
 * officially-supported path, set AZURE_SPEECH_KEY/AZURE_SPEECH_REGION
 * instead (see AzureTtsProvider above) — it takes priority when present.
 */
class EdgeTtsProvider implements TtsProvider {
  name = "edge-tts";
  constructor(private voice: string = process.env.AZURE_SPEECH_VOICE || "mn-MN-YesuiNeural") {}

  async synthesize({ text }: TtsParams): Promise<TtsResult> {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(this.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer) => chunks.push(chunk));
      audioStream.on("end", () => resolve());
      audioStream.on("error", reject);
    });
    tts.close();

    if (chunks.length === 0) throw new Error("Edge TTS returned no audio data");

    return { audioBase64: Buffer.concat(chunks).toString("base64"), mimeType: "audio/mpeg" };
  }
}

let cached: TtsProvider | null = null;

export function getTtsProvider(): TtsProvider {
  if (cached) return cached;

  const override = process.env.TTS_PROVIDER?.toLowerCase();

  if (override === "mock") {
    cached = new MockTtsProvider();
  } else if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) {
    cached = new AzureTtsProvider(process.env.AZURE_SPEECH_KEY, process.env.AZURE_SPEECH_REGION);
  } else {
    cached = new EdgeTtsProvider();
  }

  return cached;
}
