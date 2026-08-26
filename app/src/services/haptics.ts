import * as Haptics from "expo-haptics";

// A non-audio feedback channel. The blueprint (§12) puts hazards at the
// highest priority, but a spoken warning competes with traffic, wind and
// crowd noise — exactly the environments where a hazard alert matters most.
// Vibration gets through when speech doesn't, so hazards buzz as well as
// speak. The lighter pulses give the tap-to-ask flow a confirmation that
// doesn't have to wait for the TTS round trip.
//
// Every call swallows its errors: a device with no vibration motor (or a
// simulator) must never break the flow it decorates.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function safe(run: () => Promise<void>) {
  try {
    await run();
  } catch {
    // Haptics are a bonus channel, never a requirement.
  }
}

/**
 * Three heavy pulses — deliberately unlike every other feedback in the app,
 * so "something is in your way" is recognisable without hearing a word.
 */
export function hazardPulse() {
  return safe(async () => {
    for (let i = 0; i < 3; i++) {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      await sleep(160);
    }
  });
}

/** A single light tick: recording started or stopped. */
export function tapPulse() {
  return safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** A single error buzz: something the user explicitly asked for didn't work. */
export function errorPulse() {
  return safe(() =>
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  );
}
