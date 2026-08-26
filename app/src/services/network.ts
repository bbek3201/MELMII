import NetInfo from "@react-native-community/netinfo";

/** Returns false when the device is definitely offline. Returns true when
 * unsure (some platforms/simulators report null), so we don't block a
 * request that might actually succeed. */
export async function isOnline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    if (state.isConnected === false) return false;
    if (state.isInternetReachable === false) return false;
    return true;
  } catch {
    return true;
  }
}
