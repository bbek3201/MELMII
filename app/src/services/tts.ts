import * as Speech from "expo-speech";
import { Audio } from "expo-av";
// expo-file-system's default export was rewritten around a new File/Paths
// class API in SDK 54; the /legacy subpath keeps the readAsStringAsync-style
// API this file relies on.
import * as FileSystem from "expo-file-system/legacy";
import { AccessibilityInfo } from "react-native";
import { config } from "@/constants/config";
import { speakRemote } from "./api";

// --- Provider abstraction -------------------------------------------------
// A "TTS provider" here is any function that can turn Mongolian text into
// spoken audio on the device. Two are implemented: the on-device engine
// (works offline, voice quality/language support varies by device) and a
// remote provider (calls the backend's /api/speak, which can plug in any
// real Mongolian TTS vendor). Adding a third provider means adding one
// function here and one branch in `speak()` — no screen code changes.

interface SpeakOptions {
  /** If true, also fires an OS-level accessibility announcement (useful as
   * a redundant channel when a screen reader is active). Defaults to true. */
  announce?: boolean;
  onDone?: () => void;
}

let currentSound: Audio.Sound | null = null;

async function stopCurrentAudio() {
  if (currentSound) {
    try {
      await currentSound.stopAsync();
      await currentSound.unloadAsync();
    } catch {
      // ignore
    }
    currentSound = null;
  }
}

async function speakOnDevice(text: string, onDone?: () => void) {
  Speech.speak(text, {
    language: "mn-MN",
    pitch: 1.0,
    rate: 0.95,
    onDone,
    onStopped: onDone,
    onError: onDone,
  });
}

async function speakRemoteAudio(text: string, onDone?: () => void): Promise<boolean> {
  try {
    const result = await speakRemote(text);
    if (!result.audioBase64) return false;

    const fileUri = `${FileSystem.cacheDirectory}melmii-tts-${Date.now()}.mp3`;
    await FileSystem.writeAsStringAsync(fileUri, result.audioBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    await stopCurrentAudio();
    const { sound } = await Audio.Sound.createAsync(
      { uri: fileUri },
      { shouldPlay: true }
    );
    currentSound = sound;

    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        onDone?.();
        sound.unloadAsync().catch(() => {});
      }
    });

    return true;
  } catch {
    return false;
  }
}

/** Stops the currently running device speech, if any. */
export function stopSpeaking() {
  Speech.stop();
  stopCurrentAudio();
}

/**
 * Speaks Mongolian text aloud. Tries the remote provider first (when
 * enabled and reachable) for higher-quality Mongolian speech, and always
 * falls back to the on-device engine so the app keeps talking even fully
 * offline or when no remote TTS key is configured.
 */
export async function speak(text: string, options: SpeakOptions = {}) {
  const { announce = true, onDone } = options;

  if (!text || text.trim().length === 0) return;

  if (announce) {
    AccessibilityInfo.announceForAccessibility(text);
  }

  stopSpeaking();

  if (config.useRemoteTts) {
    const played = await speakRemoteAudio(text, onDone);
    if (played) return;
  }

  await speakOnDevice(text, onDone);
}
