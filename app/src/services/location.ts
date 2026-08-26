import * as Location from "expo-location";

export interface SimpleLocation {
  latitude: number;
  longitude: number;
}

/** Returns null if permission isn't granted or the fetch fails — callers
 * must treat a null location as "proceed without location", never block on
 * it. Location is only ever requested from the SOS flow. */
export async function getCurrentLocationIfGranted(): Promise<SimpleLocation | null> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== "granted") return null;

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch {
    return null;
  }
}

export function toMapsLink(location: SimpleLocation): string {
  return `https://maps.google.com/?q=${location.latitude},${location.longitude}`;
}
