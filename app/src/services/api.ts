import { config } from "@/constants/config";
import { strings } from "@/constants/strings";
import { ApiError } from "@/types";
import type { AnalyzeMode, AnalyzeResponse, SpeakResponse, TranscribeResponse } from "@/types";
import { isOnline } from "./network";

async function postJson<T>(path: string, body: unknown): Promise<T> {
  if (!(await isOnline())) {
    throw new ApiError("network", strings.errors.noInternet);
  }

  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network", strings.errors.noInternet);
  }

  if (!res.ok) {
    let message = strings.errors.aiFailed;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore, use default message
    }
    throw new ApiError("server", message);
  }

  return res.json() as Promise<T>;
}

export async function analyzeImage(
  imageBase64: string,
  mode: AnalyzeMode,
  question?: string,
  /** What was spoken recently, so continuous watch doesn't repeat itself. */
  recentlySpoken?: string[]
): Promise<AnalyzeResponse> {
  return postJson<AnalyzeResponse>("/api/analyze", {
    image: imageBase64,
    mode,
    question,
    recentlySpoken,
  });
}

export async function transcribeAudio(
  audioBase64: string,
  mimeType: string
): Promise<TranscribeResponse> {
  return postJson<TranscribeResponse>("/api/transcribe", {
    audio: audioBase64,
    mimeType,
    language: "mn-MN",
  });
}

export async function speakRemote(text: string): Promise<SpeakResponse> {
  return postJson<SpeakResponse>("/api/speak", { text, language: "mn-MN" });
}
