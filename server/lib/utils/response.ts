import type { NextApiResponse } from "next";

/** Mongolian, user-speakable fallback message for unexpected server errors. */
export const GENERIC_ERROR_MESSAGE =
  "Уучлаарай, одоогоор зургийг таньж чадсангүй. Дахин оролдоно уу.";

export function sendError(
  res: NextApiResponse,
  status: number,
  message: string,
  details?: unknown
) {
  if (details) {
    // eslint-disable-next-line no-console
    console.error(message, details);
  }
  res.status(status).json({ error: message });
}
