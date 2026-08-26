import { Platform } from "react-native";
import { Audio } from "expo-av";
// See tts.ts for why this uses the /legacy subpath.
import * as FileSystem from "expo-file-system/legacy";
import { transcribeAudio } from "./api";

// --- Provider abstraction -------------------------------------------------
// Recording always happens on-device (expo-av); transcription is delegated
// to the backend's /api/transcribe, which itself abstracts over STT
// providers (Gemini / OpenAI Whisper, swappable later). This file is the
// only place that needs to change if on-device speech recognition (e.g. a
// native module) is added as an alternative to server-side transcription.

// expo-av's HIGH_QUALITY preset records .m4a on both platforms, but Gemini
// does NOT accept audio/mp4 or m4a inline (its supported list is
// wav/mp3/aiff/aac/ogg/flac). So record in a format Gemini accepts on each
// platform: raw AAC (ADTS) on Android, LINEAR PCM in a .wav container on
// iOS. Whisper accepts both of these too, so this works for either backend
// provider.
const RECORDING_OPTIONS: Audio.RecordingOptions = {
  isMeteringEnabled: false,
  android: {
    extension: ".aac",
    outputFormat: Audio.AndroidOutputFormat.AAC_ADTS,
    audioEncoder: Audio.AndroidAudioEncoder.AAC,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 64000,
  },
  ios: {
    extension: ".wav",
    outputFormat: Audio.IOSOutputFormat.LINEARPCM,
    audioQuality: Audio.IOSAudioQuality.HIGH,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 256000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: "audio/webm",
    bitsPerSecond: 64000,
  },
};

/** MIME type matching what RECORDING_OPTIONS produces on this platform. */
const RECORDING_MIME_TYPE = Platform.OS === "ios" ? "audio/wav" : "audio/aac";

let activeRecording: Audio.Recording | null = null;

export async function startRecording(): Promise<void> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  const { recording } = await Audio.Recording.createAsync(RECORDING_OPTIONS);
  activeRecording = recording;
}

/** Stops the active recording and returns the transcribed Mongolian text. */
export async function stopRecordingAndTranscribe(): Promise<string> {
  if (!activeRecording) {
    throw new Error("No active recording to stop.");
  }

  const recording = activeRecording;
  activeRecording = null;

  await recording.stopAndUnloadAsync();
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false });

  const uri = recording.getURI();
  if (!uri) throw new Error("Recording produced no file URI.");

  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const { text } = await transcribeAudio(base64, RECORDING_MIME_TYPE);
  return text;
}

export function isRecording(): boolean {
  return activeRecording !== null;
}

export async function cancelRecording(): Promise<void> {
  if (!activeRecording) return;
  const recording = activeRecording;
  activeRecording = null;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // ignore
  }
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
}
