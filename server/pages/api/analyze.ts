import type { NextApiRequest, NextApiResponse } from "next";
import { getVisionProvider } from "../../lib/ai/visionProvider";
import { GENERIC_ERROR_MESSAGE, sendError } from "../../lib/utils/response";
import type { AnalyzeMode } from "../../lib/ai/types";

const VALID_MODES: AnalyzeMode[] = ["scene", "object", "text", "money", "product"];

export const config = {
  api: {
    bodyParser: { sizeLimit: "10mb" },
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return sendError(res, 405, "Only POST is supported.");
  }

  const { image, question, mode, recentlySpoken } = req.body ?? {};

  if (!image || typeof image !== "string") {
    return sendError(res, 400, "`image` (base64 string) is required.");
  }

  const resolvedMode: AnalyzeMode = VALID_MODES.includes(mode) ? mode : "scene";

  try {
    const provider = getVisionProvider();
    const result = await provider.analyze({
      imageBase64: image,
      question: typeof question === "string" ? question : undefined,
      mode: resolvedMode,
      // Continuous-watch mode sends what it already said so the model can
      // stay quiet instead of repeating itself.
      recentlySpoken: Array.isArray(recentlySpoken)
        ? recentlySpoken.filter((s: unknown): s is string => typeof s === "string").slice(-5)
        : undefined,
    });

    return res.status(200).json(result);
  } catch (err) {
    return sendError(res, 502, GENERIC_ERROR_MESSAGE, err);
  }
}
