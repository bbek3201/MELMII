// Central place for env-driven configuration. Edit the .env file rather than
// this file for per-deployment values.

export const config = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000",
  useRemoteTts: process.env.EXPO_PUBLIC_USE_REMOTE_TTS !== "false",

  // Predefined SOS contact — there is intentionally no in-app settings
  // screen for the MVP, so this is the one place to change it.
  sosPhoneNumber: process.env.EXPO_PUBLIC_SOS_PHONE_NUMBER || "+97699112233",
  sosSmsMessage:
    process.env.EXPO_PUBLIC_SOS_SMS_MESSAGE || "Надад тусламж хэрэгтэй байна.",

  // How long a voice-question recording can run before auto-stopping, ms.
  maxRecordingMs: 12000,

  // --- Continuous watch (blueprint §4 / §16 cost control) ---
  // The app samples a frame on this interval rather than streaming every
  // frame to the cloud. Longer = cheaper and less chatty, shorter = faster
  // hazard reaction. 7s is a deliberate middle ground that also keeps a free
  // Gemini tier usable for a realistic session.
  watchIntervalMs: Number(process.env.EXPO_PUBLIC_WATCH_INTERVAL_MS) || 7000,

  // Whether continuous watch starts automatically when the app opens.
  autoStartWatch: process.env.EXPO_PUBLIC_AUTO_START_WATCH !== "false",

  // How many recent utterances are sent back to the model to suppress
  // repeats (the "cooldown" idea from the blueprint).
  recentMemorySize: 5,

  // How many watch ticks must fail in a row before the app says the backend
  // is unreachable. Individual ticks fail silently (a dropped frame is
  // normal); this is the point at which staying quiet becomes misleading.
  offlineNoticeAfterFailures:
    Number(process.env.EXPO_PUBLIC_OFFLINE_NOTICE_AFTER_FAILURES) || 3,

  // --- Capture size (the single biggest lever on response time) ---
  // Upload dominates latency: a measured 569KB base64 image took 44s
  // end-to-end where a 78KB one took 8s. Vision models don't benefit from
  // full phone resolution, so downscale before sending. Raise if fine text
  // (small labels, receipts) turns out to be unreadable.
  captureWidth: Number(process.env.EXPO_PUBLIC_CAPTURE_WIDTH) || 1024,
  captureQuality: Number(process.env.EXPO_PUBLIC_CAPTURE_QUALITY) || 0.5,

  // --- On-device frame filtering (motion gate) ---
  // Skips the AI call entirely when the phone hasn't moved since the last
  // look, on the reasoning that a stationary camera sees a stationary scene.
  // This is the main lever on API cost/quota: a user holding still costs
  // nothing at all.
  //
  // Accumulated accelerometer delta below this counts as "didn't move".
  // Raise it if the app goes quiet while you *are* moving; lower it if it
  // keeps re-analysing while you hold still.
  motionThreshold: Number(process.env.EXPO_PUBLIC_MOTION_THRESHOLD) || 0.35,

  // Even with no movement at all, take another look this often, so a scene
  // that changes on its own (someone walks in, a door opens) is still caught.
  stillRecheckMs: Number(process.env.EXPO_PUBLIC_STILL_RECHECK_MS) || 30000,
};
