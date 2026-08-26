import type { AnalyzeMode } from "@/types";

// Voice commands from the product blueprint (§2 "Апп нээх үе", §3.8):
// "зогс", "уншаад өг", "энэ юу вэ?", "мөнгө тань", "юу аюултай байна?".
//
// Matching is deliberately loose keyword matching rather than exact phrases:
// speech-to-text output for Mongolian varies a lot (spelling, endings,
// transliteration), and a blind user shouldn't have to say a magic phrase
// exactly. Anything that isn't recognised as a command falls through and is
// treated as a free-form question to the vision model, which is the safe
// default — the user still gets an answer either way.

export type VoiceCommand =
  | { kind: "stop" }
  | { kind: "repeat" }
  | { kind: "mode"; mode: AnalyzeMode }
  | { kind: "question"; text: string };

function normalize(text: string): string {
  return text.toLowerCase().replace(/[.,!?;:"'()]/g, " ").replace(/\s+/g, " ").trim();
}

function containsAny(haystack: string, needles: string[]): boolean {
  return needles.some((n) => haystack.includes(n));
}

export function parseVoiceCommand(rawText: string): VoiceCommand {
  const text = normalize(rawText);

  if (text.length === 0) return { kind: "question", text: "" };

  // "зогс" / "болъё" / "чимээгүй" — stop talking / stop watching.
  if (containsAny(text, ["зогс", "болъё", "болио", "чимээгүй", "дуугүй", "зогсоо"])) {
    return { kind: "stop" };
  }

  // "дахин хэл" / "давт"
  if (containsAny(text, ["дахин хэл", "давт", "дахиад хэл"])) {
    return { kind: "repeat" };
  }

  // "мөнгө тань" — money recognition
  if (containsAny(text, ["мөнгө", "төгрөг", "дэвсгэрт", "мунгу"])) {
    return { kind: "mode", mode: "money" };
  }

  // "уншаад өг" / "унш" — OCR / text reading
  if (containsAny(text, ["унш", "бичсэн", "бичиг", "бичвэр", "юу гэж бич"])) {
    return { kind: "mode", mode: "text" };
  }

  // Product / price / expiry
  if (containsAny(text, ["үнэ", "хугацаа", "бүтээгдэхүүн", "ямар бараа"])) {
    return { kind: "mode", mode: "product" };
  }

  // "энэ юу вэ" — single object identification
  if (containsAny(text, ["энэ юу", "юу вэ", "энэ юу вэ", "ямар юм"])) {
    return { kind: "mode", mode: "object" };
  }

  // Anything else: ask the vision model directly with the user's own words.
  return { kind: "question", text: rawText.trim() };
}
