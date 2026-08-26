import type {
  AnalyzeParams,
  AnalyzeResult,
  DetectedObject,
  Direction,
  EventPriority,
  EventType,
  VisionProvider,
} from "./types";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompts";

function toDataUri(imageBase64: string): string {
  if (imageBase64.startsWith("data:")) return imageBase64;
  return `data:image/jpeg;base64,${imageBase64}`;
}

const EVENT_TYPES: EventType[] = [
  "hazard",
  "object",
  "text",
  "money",
  "product",
  "navigation",
];
const PRIORITIES: EventPriority[] = ["critical", "high", "normal", "low"];
const DIRECTIONS: Direction[] = [
  "front",
  "front-left",
  "front-right",
  "left",
  "right",
  "behind",
  "back-left",
  "back-right",
];

/** Accepts a few spellings the model might emit for a direction. */
function toDirection(value: unknown): Direction | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return (DIRECTIONS as string[]).includes(normalized)
    ? (normalized as Direction)
    : undefined;
}

/** Positive, finite metres only; anything else is treated as "unknown". */
function toDistance(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseObjects(value: unknown): DetectedObject[] | undefined {
  if (!Array.isArray(value)) return undefined;

  const objects = value
    .map((entry): DetectedObject | null => {
      if (!entry || typeof entry !== "object") return null;
      const name = String((entry as any).name ?? "").trim();
      if (!name) return null;
      return {
        name,
        direction: toDirection((entry as any).direction),
        distance: toDistance((entry as any).distance_m ?? (entry as any).distance),
      };
    })
    .filter((o): o is DetectedObject => o !== null)
    // Cap it: the prompt asks for at most 5, but don't trust that blindly —
    // a runaway list would make the spoken sentence unusable.
    .slice(0, 8);

  return objects.length > 0 ? objects : undefined;
}

/**
 * Turns the model's JSON event into an AnalyzeResult, tolerating the usual
 * LLM quirks (markdown code fences, stray prose around the JSON, missing or
 * bogus enum values). Falls back to treating the whole reply as a plain
 * spoken sentence, so a model that ignores the JSON instruction still
 * produces something useful rather than an error.
 */
export function parseEventJson(raw: string): AnalyzeResult {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  let parsed: any;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Model returned prose (or JSON embedded in prose) — try to find an object.
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch {
        parsed = null;
      }
    }
  }

  if (!parsed || typeof parsed !== "object") {
    // The reply looked like it was *trying* to be JSON (starts with `{` or a
    // code fence) but didn't parse — almost always a truncated response.
    // Speaking the raw braces/escapes at a blind user would be worse than
    // saying nothing, so try to recover just the message text, and if even
    // that fails, stay silent rather than read JSON aloud.
    if (cleaned.startsWith("{") || raw.trimStart().startsWith("```")) {
      const salvaged = cleaned.match(/"(?:message_mn|answer)"\s*:\s*"((?:[^"\\]|\\.)*)/);
      const text = salvaged?.[1]?.replace(/\\"/g, '"').replace(/\\n/g, " ").trim() ?? "";
      return {
        answer: text,
        confidence: 0.3,
        eventType: "object",
        priority: "normal",
        // Only speak a salvaged fragment if it's long enough to be a real
        // sentence rather than a cut-off word.
        shouldSpeak: text.length > 15,
      };
    }

    return {
      answer: cleaned,
      confidence: 0.5,
      eventType: "object",
      priority: "normal",
      shouldSpeak: cleaned.length > 0,
    };
  }

  const answer = String(parsed.message_mn ?? parsed.answer ?? "").trim();

  const eventType: EventType = EVENT_TYPES.includes(parsed.event_type)
    ? parsed.event_type
    : "object";

  const priority: EventPriority = PRIORITIES.includes(parsed.priority)
    ? parsed.priority
    : eventType === "hazard"
    ? "high"
    : "normal";

  const direction = toDirection(parsed.direction);
  const distance = toDistance(parsed.distance_m);
  const objects = parseObjects(parsed.objects);

  const rawConfidence = Number(parsed.confidence);
  const confidence =
    Number.isFinite(rawConfidence) && rawConfidence >= 0 && rawConfidence <= 1
      ? rawConfidence
      : 0.7;

  // A hazard is always spoken, even if the model tried to suppress it.
  const shouldSpeak =
    answer.length > 0 && (eventType === "hazard" || parsed.should_speak !== false);

  return {
    answer,
    confidence,
    eventType,
    priority,
    direction,
    distance,
    objects,
    shouldSpeak,
  };
}

/**
 * Returns believable, spatially-focused Mongolian answers without calling any
 * external API. Used automatically when no AI provider key is configured, so
 * the app is testable end-to-end with zero setup.
 */
class MockVisionProvider implements VisionProvider {
  name = "mock";

  async analyze({ mode, question, recentlySpoken }: AnalyzeParams): Promise<AnalyzeResult> {
    // Tiny artificial delay so the UI's loading/speaking states are exercised.
    await new Promise((r) => setTimeout(r, 400));

    const base = {
      confidence: 0.5,
      priority: "normal" as EventPriority,
      shouldSpeak: true,
    };

    // In continuous-watch mode, go quiet after the first message so the mock
    // exercises the same "stay silent unless something changed" path the real
    // provider takes, instead of repeating forever.
    if (recentlySpoken && recentlySpoken.length > 0 && !question) {
      return { ...base, answer: "", eventType: "object", shouldSpeak: false };
    }

    if (mode === "text") {
      return {
        ...base,
        answer: 'Энэ бол жишээ горим байна. Энэ баримт дээр "Жишээ бичвэр" гэж бичсэн байна.',
        eventType: "text",
      };
    }

    if (mode === "money") {
      return {
        ...base,
        answer: "Энэ бол жишээ горим байна. Таны гарт 5,000 төгрөгийн дэвсгэрт байна.",
        eventType: "money",
      };
    }

    if (mode === "product") {
      return {
        ...base,
        answer:
          "Энэ бол жишээ горим байна. Сүү байна. Үнэ 3,800 төгрөг. Хугацаа 2026 оны 9 сарын 15 хүртэл.",
        eventType: "product",
      };
    }

    if (mode === "object") {
      return {
        ...base,
        answer:
          "Энэ бол жишээ горим байна. Таны өмнө байгаа зүйл нь дугуй хэлбэртэй, гартаа багтахуйц хэмжээтэй объект байна.",
        eventType: "object",
      };
    }

    if (question && question.trim().length > 0) {
      return {
        ...base,
        answer: `Энэ бол жишээ горим байна. Таны асуусан "${question.trim()}" асуултад: таны урд ойролцоогоор 2 метрийн зайд ширээ, түүн дээр аяга байна.`,
        eventType: "object",
        direction: "front",
        distance: 2,
      };
    }

    return {
      ...base,
      answer:
        "Энэ бол жишээ горим байна. Таны зүүн урд 2 метрт ширээ байна. " +
        "Баруун талд 1 метр хагасын зайд сандал байна.",
      eventType: "object",
      direction: "front-left",
      distance: 2,
      objects: [
        { name: "ширээ", direction: "front-left", distance: 2 },
        { name: "сандал", direction: "right", distance: 1.5 },
      ],
    };
  }
}

/** OpenAI GPT-4o(-mini) vision, called via the Chat Completions REST API.
 * Also the base for any OpenAI-compatible endpoint (see
 * GeminiVisionProvider). */
class OpenAIVisionProvider implements VisionProvider {
  name: string;
  constructor(
    private apiKey: string,
    private model: string = process.env.OPENAI_VISION_MODEL || "gpt-4o-mini",
    /** Overridable so any OpenAI-compatible endpoint can reuse this class —
     * see GeminiVisionProvider below. */
    private baseUrl: string = "https://api.openai.com/v1",
    /** Provider label used in error messages and /api/health. */
    label: string = "openai",
    /** Extra request-body fields for endpoint-specific options. */
    private extraBody: Record<string, unknown> = {}
  ) {
    this.name = label;
  }

  async analyze({
    imageBase64,
    question,
    mode,
    recentlySpoken,
  }: AnalyzeParams): Promise<AnalyzeResult> {
    const userPrompt = buildUserPrompt(mode, question, recentlySpoken);

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        // Generous headroom: reasoning models (Gemini 3.x) spend a few
        // hundred tokens thinking before emitting the JSON, and those count
        // against this limit. Too low and the JSON arrives truncated.
        max_tokens: 1200,
        response_format: { type: "json_object" },
        ...this.extraBody,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              { type: "image_url", image_url: { url: toDataUri(imageBase64) } },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`${this.name} vision request failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as any;
    const content: string | undefined = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error(`${this.name} vision response had no content`);

    return parseEventJson(content);
  }
}

/**
 * Google Gemini vision. Gemini exposes an OpenAI-compatible
 * /chat/completions endpoint that accepts base64 `image_url` data URIs, so
 * this reuses OpenAIVisionProvider wholesale rather than duplicating the
 * request/response handling.
 *
 * This is the recommended free option: an API key from
 * https://aistudio.google.com/apikey needs only a Google account (no credit
 * card) and includes a free tier. Note that on the free tier Google may use
 * prompts/outputs to improve their models — worth knowing before pointing a
 * camera at anything sensitive.
 */
class GeminiVisionProvider extends OpenAIVisionProvider {
  constructor(apiKey: string) {
    super(
      apiKey,
      // gemini-3.5-flash-lite is the default because it spends *zero*
      // thinking tokens, which measured both faster and far more consistent
      // than the reasoning Flash models: ~2.3s steady, vs gemini-3.6-flash
      // swinging between 0.4s and 16s and sometimes burning the whole token
      // budget on thinking and returning no answer at all. For a camera that
      // samples every few seconds, predictable latency beats peak capability.
      // gemini-2.5-flash is closed to newly created API keys entirely.
      // Override with GEMINI_VISION_MODEL to try gemini-3.6-flash /
      // gemini-3.7-flash (raise max_tokens if you do).
      process.env.GEMINI_VISION_MODEL || "gemini-3.5-flash-lite",
      "https://generativelanguage.googleapis.com/v1beta/openai",
      "gemini",
      // Gemini 3.x always spends some tokens "thinking"; "low" keeps that
      // cost and latency down, which matters because continuous watch calls
      // this every few seconds. ("none" is rejected by the API.)
      { reasoning_effort: "low" }
    );
  }
}

/** Anthropic Claude vision, called via the Messages API. */
class AnthropicVisionProvider implements VisionProvider {
  name = "anthropic";
  constructor(
    private apiKey: string,
    private model: string = process.env.ANTHROPIC_VISION_MODEL || "claude-sonnet-5"
  ) {}

  async analyze({
    imageBase64,
    question,
    mode,
    recentlySpoken,
  }: AnalyzeParams): Promise<AnalyzeResult> {
    const userPrompt = buildUserPrompt(mode, question, recentlySpoken);
    const base64Data = imageBase64.startsWith("data:")
      ? imageBase64.split(",")[1]
      : imageBase64;

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 300,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: { type: "base64", media_type: "image/jpeg", data: base64Data },
              },
              { type: "text", text: userPrompt },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Anthropic vision request failed (${res.status}): ${body}`);
    }

    const data = (await res.json()) as any;
    const content: string | undefined = data?.content?.[0]?.text?.trim();
    if (!content) throw new Error("Anthropic vision response had no content");

    return parseEventJson(content);
  }
}

let cached: VisionProvider | null = null;

export function getVisionProvider(): VisionProvider {
  if (cached) return cached;

  const provider = (process.env.AI_PROVIDER || "").toLowerCase();

  // An explicit AI_PROVIDER wins; otherwise fall back to whichever key is
  // present, preferring Gemini since it's the one with a free tier.
  if (provider === "gemini" && process.env.GEMINI_API_KEY) {
    cached = new GeminiVisionProvider(process.env.GEMINI_API_KEY);
  } else if (provider === "openai" && process.env.OPENAI_API_KEY) {
    cached = new OpenAIVisionProvider(process.env.OPENAI_API_KEY);
  } else if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    cached = new AnthropicVisionProvider(process.env.ANTHROPIC_API_KEY);
  } else if (process.env.GEMINI_API_KEY) {
    cached = new GeminiVisionProvider(process.env.GEMINI_API_KEY);
  } else if (process.env.OPENAI_API_KEY) {
    cached = new OpenAIVisionProvider(process.env.OPENAI_API_KEY);
  } else if (process.env.ANTHROPIC_API_KEY) {
    cached = new AnthropicVisionProvider(process.env.ANTHROPIC_API_KEY);
  } else {
    cached = new MockVisionProvider();
  }

  return cached;
}
