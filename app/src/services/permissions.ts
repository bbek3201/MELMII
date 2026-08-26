import { Camera } from "expo-camera";
import { Audio } from "expo-av";
import * as Location from "expo-location";
import { strings } from "@/constants/strings";
import { speak } from "./tts";

export async function ensureCameraPermission(): Promise<boolean> {
  const { status } = await Camera.requestCameraPermissionsAsync();
  if (status !== "granted") {
    await speak(strings.errors.cameraPermissionDenied);
    return false;
  }
  return true;
}

export async function ensureMicrophonePermission(): Promise<boolean> {
  const { status } = await Audio.requestPermissionsAsync();
  if (status !== "granted") {
    await speak(strings.errors.microphonePermissionDenied);
    return false;
  }
  return true;
}

/** Only ever called from the SOS flow, and only after the user has
 * explicitly triggered SOS — never proactively on app start. */
export async function ensureLocationPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== "granted") {
    await speak(strings.errors.locationPermissionDenied);
    return false;
  }
  return true;
}
