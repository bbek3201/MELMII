import type { NextApiRequest, NextApiResponse } from "next";
import { getVisionProvider } from "../../lib/ai/visionProvider";
import { getSttProvider } from "../../lib/ai/sttProvider";
import { getTtsProvider } from "../../lib/ai/ttsProvider";
import { getOcrProvider } from "../../lib/ai/ocrProvider";

export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  const providers = {
    vision: getVisionProvider().name,
    stt: getSttProvider().name,
    tts: getTtsProvider().name,
    ocr: getOcrProvider().name,
  };

  // Surface mock providers loudly: a "mock" vision provider means the app
  // answers with canned example text instead of describing what the camera
  // actually sees, which is confusing to diagnose from the phone alone.
  const warnings: string[] = [];
  if (providers.vision === "mock") {
    warnings.push(
      "vision=mock — камерыг ҮНЭХЭЭР танихгүй, зөвхөн жишээ хариулт ярина. " +
        "server/.env.local дотор GEMINI_API_KEY оруулна уу " +
        "(үнэгүй: https://aistudio.google.com/apikey), дараа нь backend-ээ дахин асаана уу."
    );
  }
  if (providers.stt === "mock") {
    warnings.push(
      "stt=mock — таны асуултыг танихгүй, үргэлж ижил жишээ асуулт болгож хувиргана. " +
        "GEMINI_API_KEY оруулбал энэ мөн засагдана."
    );
  }

  res.status(200).json({ ok: true, providers, warnings });
}
