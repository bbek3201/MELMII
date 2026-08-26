import type { NextApiRequest, NextApiResponse } from "next";
import { getSttProvider } from "../../lib/ai/sttProvider";
import { GENERIC_ERROR_MESSAGE, sendError } from "../../lib/utils/response";

export const config = {
  api: {
    bodyParser: { sizeLimit: "10mb" },
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return sendError(res, 405, "Only POST is supported.");
  }

  const { audio, mimeType, language } = req.body ?? {};

  if (!audio || typeof audio !== "string") {
    return sendError(res, 400, "`audio` (base64 string) is required.");
  }

  try {
    const provider = getSttProvider();
    const text = await provider.transcribe({
      audioBase64: audio,
      mimeType: typeof mimeType === "string" ? mimeType : "audio/m4a",
      language: typeof language === "string" ? language : "mn-MN",
    });

    return res.status(200).json({ text });
  } catch (err) {
    return sendError(res, 502, GENERIC_ERROR_MESSAGE, err);
  }
}
