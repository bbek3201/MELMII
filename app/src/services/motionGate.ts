// Pure decision logic for the on-device motion gate, deliberately kept in its
// own module with no React Native / expo-sensors imports so it can be unit
// tested in plain Node (see __tests__/motion.test.ts). The sensor plumbing
// lives in motion.ts.

export interface MotionGateOptions {
  motionThreshold: number;
  stillRecheckMs: number;
}

/**
 * Decides whether a watch tick should spend an AI call.
 *
 * The dangerous failure direction is skipping too eagerly: that makes the app
 * silently stop describing the world, which for a blind user is worse than a
 * wasted API call. So both "sensor unavailable" and "it's been a while" fall
 * through to analysing.
 *
 * @param movement        accumulated movement, or null if the sensor is unavailable
 * @param msSinceLastLook time since the last analysis actually ran
 */
export function shouldAnalyze(
  movement: number | null,
  msSinceLastLook: number,
  opts: MotionGateOptions
): boolean {
  // No sensor reading means "unknown", not "stationary" — never let a missing
  // sensor mute the app.
  if (movement === null) return true;

  // Enough time has passed that the scene deserves another look regardless of
  // movement (someone walked in, a door opened, the light changed).
  if (msSinceLastLook >= opts.stillRecheckMs) return true;

  return movement >= opts.motionThreshold;
}
