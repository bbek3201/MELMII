import type { NextApiRequest, NextApiResponse } from "next";
import { getOcrProvider } from "../../lib/ai/ocrProvider";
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

  const { image } = req.body ?? {};

  if (!image || typeof image !== "string") {
    return sendError(res, 400, "`image` (base64 string) is required.");
  }

  try {
    const provider = getOcrProvider();
    const text = await provider.extractText(image);
    return res.status(200).json({ answer: text, confidence: 0.8 });
  } catch (err) {
    return sendError(res, 502, GENERIC_ERROR_MESSAGE, err);
  }
}
