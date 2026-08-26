import type { OcrProvider } from "./types";
import { getVisionProvider } from "./visionProvider";

class MockOcrProvider implements OcrProvider {
  name = "mock";
  async extractText(_: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 300));
    return 'Энэ бол жишээ горим байна. Энэ баримт дээр "Жишээ бичвэр" гэж бичсэн байна.';
  }
}

/** Google Cloud Vision text detection — a dedicated OCR engine, generally
 * more accurate on dense documents/labels than asking a vision LLM. */
class GoogleVisionOcrProvider implements OcrProvider {
  name = "google-vision";
  constructor(private apiKey: string) {}

  async extractText(imageBase64: string): Promise<string> {
    const base64Data = imageBase64.startsWith("data:")
      ? imageBase64.split(",")[1]
      : imageBase64;

    const res = await fetch(
      `https://vision.googleapis.com/v1/images:annotate?key=${this.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requests: [
            {
              image: { content: base64Data },
              features: [{ type: "TEXT_DETECTION" }],
            },
          ],
        }),
      }
    );

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Google Vision OCR failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as any;
    const text: string | undefined =
      data?.responses?.[0]?.fullTextAnnotation?.text?.trim();

    if (!text) return "Бичвэр олдсонгүй.";
    return text;
  }
}

/** Falls back to asking the configured vision LLM to read text out loud in
 * a natural Mongolian sentence — used when no dedicated OCR key is set but a
 * vision provider (OpenAI/Anthropic) is available. */
class VisionLlmOcrProvider implements OcrProvider {
  name = "vision-llm";
  async extractText(imageBase64: string): Promise<string> {
    const result = await getVisionProvider().analyze({
      imageBase64,
      mode: "text",
    });
    return result.answer;
  }
}

let cached: OcrProvider | null = null;

export function getOcrProvider(): OcrProvider {
  if (cached) return cached;

  if (process.env.GOOGLE_VISION_API_KEY) {
    cached = new GoogleVisionOcrProvider(process.env.GOOGLE_VISION_API_KEY);
  } else if (
    process.env.GEMINI_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.ANTHROPIC_API_KEY
  ) {
    cached = new VisionLlmOcrProvider();
  } else {
    cached = new MockOcrProvider();
  }

  return cached;
}
