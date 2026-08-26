import type { SttParams, SttProvider } from "./types";

class MockSttProvider implements SttProvider {
  name = "mock";
  async transcribe(_: SttParams): Promise<string> {
    await new Promise((r) => setTimeout(r, 200));
    return "Миний урд юу байна?";
  }
}

/** OpenAI Whisper transcription via the REST API (multipart/form-data). */
class OpenAIWhisperProvider implements SttProvider {
  name = "openai-whisper";
  constructor(private apiKey: string) {}

  async transcribe({ audioBase64, mimeType, language }: SttParams): Promise<string> {
    const buffer = Buffer.from(audioBase64, "base64");
    const form = new FormData();
    const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp3") ? "mp3" : "m4a";
    form.append("file", new Blob([buffer], { type: mimeType }), `audio.${ext}`);
    form.append("model", "whisper-1");
    // "mn" = Mongolian ISO-639-1 code. Whisper accepts a hint but will still
    // auto-detect if it can't produce Mongolian output.
    form.append("language", (language || "mn").split("-")[0]);

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form as any,
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`OpenAI transcription failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as any;
    const text: string | undefined = data?.text?.trim();
    if (!text) throw new Error("OpenAI transcription returned empty text");
    return text;
  }
}

/**
 * Gemini transcription. Gemini is natively multimodal and accepts inline
 * audio, so transcription is just a generateContent call asking for a
 * transcript — no separate speech API or key needed beyond GEMINI_API_KEY.
 *
 * Supported inline audio MIME types are wav/mp3/aiff/aac/ogg/flac —
 * notably NOT audio/mp4 or m4a, which is why the mobile recorder is
 * configured to produce AAC on Android and WAV on iOS (see
 * app/src/services/stt.ts).
 */
class GeminiSttProvider implements SttProvider {
  name = "gemini";
  constructor(
    private apiKey: string,
    private model: string = process.env.GEMINI_VISION_MODEL || "gemini-3.5-flash-lite"
  ) {}

  async transcribe({ audioBase64, mimeType }: SttParams): Promise<string> {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    "Энэ аудио бичлэг дэх монгол ярианы яг үгчилсэн бичвэрийг гарга. " +
                    "Зөвхөн хэлсэн үгийг буцаа — тайлбар, эшлэл, нэмэлт тэмдэглэгээ бүү нэм. " +
                    "Хэрэв яриа сонсогдохгүй бол хоосон буцаа.",
                },
                { inline_data: { mime_type: mimeType, data: audioBase64 } },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Gemini transcription failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as any;
    const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error("Gemini transcription returned empty text");
    return text;
  }
}

let cached: SttProvider | null = null;

export function getSttProvider(): SttProvider {
  if (cached) return cached;

  // Gemini first: it's the option with a free tier, and reuses the same key
  // as the vision provider.
  if (process.env.GEMINI_API_KEY) {
    cached = new GeminiSttProvider(process.env.GEMINI_API_KEY);
  } else if (process.env.OPENAI_API_KEY) {
    cached = new OpenAIWhisperProvider(process.env.OPENAI_API_KEY);
  } else {
    cached = new MockSttProvider();
  }

  return cached;
}
