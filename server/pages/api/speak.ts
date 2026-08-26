import type { NextApiRequest, NextApiResponse } from "next";
import { getTtsProvider } from "../../lib/ai/ttsProvider";
import { GENERIC_ERROR_MESSAGE, sendError } from "../../lib/utils/response";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return sendError(res, 405, "Only POST is supported.");
  }

  const { text, language } = req.body ?? {};

  if (!text || typeof text !== "string") {
    return sendError(res, 400, "`text` (string) is required.");
  }

  try {
    const provider = getTtsProvider();
    const result = await provider.synthesize({
      text,
      language: typeof language === "string" ? language : "mn-MN",
    });

    // audioBase64 may legitimately be null (mock/no provider configured) —
    // the client falls back to on-device TTS in that case.
    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, 502, GENERIC_ERROR_MESSAGE, err);
  }
}
