import { Accelerometer } from "expo-sensors";

// On-device frame filtering, done with the accelerometer instead of pixel
// comparison.
//
// Why not compare frames? React Native can't cheaply get at raw pixel data —
// expo-image-manipulator returns encoded JPEG/PNG, and JPEG's block encoding
// means two visually identical frames still differ by many bytes, so byte
// comparison is unreliable. Decoding images in JS to hash them would cost
// more than it saves.
//
// The accelerometer is effectively free (a native sensor callback, no image
// work at all) and answers the question that actually matters for this app:
// "is the camera pointing somewhere new?" If the phone hasn't moved, the
// scene almost certainly hasn't either, so there's nothing new to say and no
// reason to spend a Gemini call.

let subscription: { remove: () => void } | null = null;

/** Accumulated movement since the last call to consumeMovement(). */
let movementAccumulator = 0;
let lastReading: { x: number; y: number; z: number } | null = null;

/**
 * Starts watching the accelerometer. Safe to call more than once; later calls
 * are ignored while a subscription is active.
 */
export function startMotionTracking(intervalMs = 200) {
  if (subscription) return;

  Accelerometer.setUpdateInterval(intervalMs);
  subscription = Accelerometer.addListener(({ x, y, z }) => {
    if (lastReading) {
      // Sum of absolute deltas across axes — a simple, cheap magnitude of
      // "how much did the phone just move".
      movementAccumulator +=
        Math.abs(x - lastReading.x) + Math.abs(y - lastReading.y) + Math.abs(z - lastReading.z);
    }
    lastReading = { x, y, z };
  });
}

export function stopMotionTracking() {
  subscription?.remove();
  subscription = null;
  lastReading = null;
  movementAccumulator = 0;
}

/**
 * Returns how much the phone moved since this was last called, and resets the
 * accumulator. Returns null when motion tracking isn't available (simulator,
 * missing sensor, permission), which callers must treat as "unknown — go
 * ahead and analyse" rather than "no movement".
 */
export function consumeMovement(): number | null {
  if (!subscription) return null;
  const movement = movementAccumulator;
  movementAccumulator = 0;
  return movement;
}

/** True when the sensor is running and delivering readings. */
export function isMotionTrackingActive(): boolean {
  return subscription !== null && lastReading !== null;
}

export async function isAccelerometerAvailable(): Promise<boolean> {
  try {
    return await Accelerometer.isAvailableAsync();
  } catch {
    return false;
  }
}

// The gate's decision rules live in motionGate.ts (no native imports, so they
// stay unit-testable); re-exported here so callers have a single entry point.
export { shouldAnalyze } from "./motionGate";
export type { MotionGateOptions } from "./motionGate";
