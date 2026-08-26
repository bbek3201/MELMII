// Shared types for the AI provider abstractions (vision, STT, TTS, OCR).
// Every provider (real or mock) implements these interfaces so providers
// can be swapped via env vars without touching API route code.

export type AnalyzeMode = "scene" | "object" | "text" | "money" | "product";

/** Event taxonomy from the product blueprint (§6 "AI Event загвар"). */
export type EventType =
  | "hazard"
  | "object"
  | "text"
  | "money"
  | "product"
  | "navigation";

export type EventPriority = "critical" | "high" | "normal" | "low";

/**
 * Eight-point compass relative to where the user is facing. The diagonals
 * matter a lot in practice: "зүүн урд" (front-left) is a very different
 * instruction from "зүүн" (directly left) when you're walking.
 *
 * "behind" and the rear diagonals can only come from a user turning around —
 * the camera can't see them — so the prompt forbids inventing them.
 */
export type Direction =
  | "front"
  | "front-left"
  | "front-right"
  | "left"
  | "right"
  | "behind"
  | "back-left"
  | "back-right";

/** One thing seen in the scene, with where it is relative to the user. */
export interface DetectedObject {
  name: string;
  direction?: Direction;
  /** Approximate distance in metres. */
  distance?: number;
}

export interface AnalyzeParams {
  /** Base64-encoded image, with or without a data: URI prefix. */
  imageBase64: string;
  /** Optional free-form question from the user, in Mongolian. */
  question?: string;
  mode: AnalyzeMode;
  /**
   * What was already spoken recently, so continuous-watch mode can avoid
   * repeating itself (blueprint §4 "cooldown" / §16 cost reduction).
   */
  recentlySpoken?: string[];
}

export interface AnalyzeResult {
  /** Short Mongolian sentence for TTS (`message_mn` in the blueprint). */
  answer: string;
  confidence: number;
  eventType: EventType;
  priority: EventPriority;
  /** Direction of the single most important thing (usually the hazard). */
  direction?: Direction;
  /** Approximate distance in metres, when the model can estimate it. */
  distance?: number;
  /** Everything located in the scene, so callers can describe a whole room. */
  objects?: DetectedObject[];
  /**
   * False when nothing new/important is in frame — continuous-watch mode
   * stays silent rather than repeating itself.
   */
  shouldSpeak: boolean;
}

export interface VisionProvider {
  name: string;
  analyze(params: AnalyzeParams): Promise<AnalyzeResult>;
}

export interface SttParams {
  /** Base64-encoded audio (no data: URI prefix required). */
  audioBase64: string;
  mimeType: string;
  /** BCP-47 language hint, defaults to Mongolian. */
  language?: string;
}

export interface SttProvider {
  name: string;
  transcribe(params: SttParams): Promise<string>;
}

export interface TtsParams {
  text: string;
  language?: string;
}

export interface TtsResult {
  /** Base64-encoded audio bytes. Null means "no audio produced, caller
   * should fall back to on-device text-to-speech". */
  audioBase64: string | null;
  mimeType: string;
}

export interface TtsProvider {
  name: string;
  synthesize(params: TtsParams): Promise<TtsResult>;
}

export interface OcrProvider {
  name: string;
  extractText(imageBase64: string): Promise<string>;
}
