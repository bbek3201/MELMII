export type AnalyzeMode = "scene" | "object" | "text" | "money" | "product";

export type EventType = "hazard" | "object" | "text" | "money" | "product" | "navigation";
export type EventPriority = "critical" | "high" | "normal" | "low";
/** Eight-point compass relative to where the user is facing. Diagonals
 * matter: "зүүн урд" (front-left) is different guidance from "зүүн" (left). */
export type Direction =
  | "front"
  | "front-left"
  | "front-right"
  | "left"
  | "right"
  | "behind"
  | "back-left"
  | "back-right";

export interface DetectedObject {
  name: string;
  direction?: Direction;
  /** Approximate distance in metres. */
  distance?: number;
}

export interface AnalyzeResponse {
  answer: string;
  confidence: number;
  eventType: EventType;
  priority: EventPriority;
  direction?: Direction;
  distance?: number;
  /** Everything located in the scene, so a whole room can be described. */
  objects?: DetectedObject[];
  /** False when nothing new/important is in frame — stay silent. */
  shouldSpeak: boolean;
}

export interface TranscribeResponse {
  text: string;
}

export interface SpeakResponse {
  audioBase64: string | null;
  mimeType: string;
}

/** Thrown by the api service so screens can speak the right Mongolian
 * message depending on failure type. */
export class ApiError extends Error {
  kind: "network" | "server";
  constructor(kind: "network" | "server", message: string) {
    super(message);
    this.kind = kind;
    this.name = "ApiError";
  }
}
