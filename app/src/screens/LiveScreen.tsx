import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { CameraView } from "expo-camera";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "@/navigation/RootNavigator";
import { colors } from "@/constants/colors";
import { strings } from "@/constants/strings";
import { config } from "@/constants/config";
import { speak, stopSpeaking } from "@/services/tts";
import { ensureCameraPermission, ensureMicrophonePermission } from "@/services/permissions";
import { startRecording, stopRecordingAndTranscribe, cancelRecording } from "@/services/stt";
import { analyzeImage } from "@/services/api";
import { parseVoiceCommand } from "@/services/voiceCommands";
import { hazardPulse, tapPulse, errorPulse } from "@/services/haptics";
import { createConnectionHealth } from "@/services/connectionHealth";
import {
  startMotionTracking,
  stopMotionTracking,
  consumeMovement,
  shouldAnalyze,
} from "@/services/motion";
import { ApiError } from "@/types";
import type { AnalyzeMode, AnalyzeResponse } from "@/types";

type Props = NativeStackScreenProps<RootStackParamList, "Live">;

type Status =
  | "checking-permission"
  | "idle"
  | "listening"
  | "transcribing"
  | "analyzing"
  | "denied";

/** Tag for the screen-sleep lock, so it's released by name and not globally. */
const KEEP_AWAKE_TAG = "melmii-watch";

const MODE_ANNOUNCEMENTS: Partial<Record<AnalyzeMode, string>> = {
  text: strings.live.modeText,
  money: strings.live.modeMoney,
  object: strings.live.modeObject,
  product: strings.live.modeProduct,
};

/**
 * The app's entire main experience, per the product blueprint:
 * camera auto-starts, continuously watches the surroundings, and speaks only
 * new or important things in Mongolian (§2, §4). Tapping anywhere asks a
 * question by voice; voice commands can stop it talking or switch modes
 * (§3.8), so a blind user never has to find a button.
 *
 * Cost/battery control (§16): frames are sampled on an interval rather than
 * streamed, and recently-spoken lines are sent back to the model so it stays
 * quiet unless something changed.
 */
export function LiveScreen({ navigation }: Props) {
  const cameraRef = useRef<CameraView | null>(null);
  const [status, setStatus] = useState<Status>("checking-permission");
  const [caption, setCaption] = useState<string>(strings.live.tapToAsk);
  const [isWatching, setIsWatching] = useState(false);
  const [lastEvent, setLastEvent] = useState<AnalyzeResponse | null>(null);

  // Refs mirror state that async loops need to read without re-subscribing.
  const busyRef = useRef(false);
  const watchingRef = useRef(false);
  const recentRef = useRef<string[]>([]);
  /** When the last actual AI analysis ran, for the still-scene recheck. */
  const lastAnalysisAtRef = useRef(0);
  const autoStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);
  /** Tracks whether repeated tick failures have crossed into "say something". */
  const connectionRef = useRef(
    createConnectionHealth(config.offlineNoticeAfterFailures)
  );
  /**
   * Set when something other than the user's own "зогс" paused the watch —
   * backgrounding the app, or opening the SOS screen. Only a pause we caused
   * is auto-resumed, so a deliberate stop stays stopped.
   */
  const resumeWhenBackRef = useRef(false);
  /** Whether this screen is the one on top of the stack right now. */
  const isFocusedRef = useRef(true);

  const remember = useCallback((line: string) => {
    recentRef.current = [...recentRef.current, line].slice(-config.recentMemorySize);
  }, []);

  const capture = useCallback(async (): Promise<string | null> => {
    if (!cameraRef.current) return null;

    // Capture without base64: a full-resolution phone photo base64-encodes to
    // roughly a megabyte, and uploading that dominates response time — a
    // measured 44s vs 8s for the same request with a downscaled image. The
    // vision model gains nothing from the extra pixels, so downscale first
    // and only then encode.
    const photo = await cameraRef.current.takePictureAsync({
      quality: 1,
      skipProcessing: true,
    });
    if (!photo?.uri) return null;

    const resized = await manipulateAsync(
      photo.uri,
      [{ resize: { width: config.captureWidth } }],
      { compress: config.captureQuality, format: SaveFormat.JPEG, base64: true }
    );
    return resized.base64 ?? null;
  }, []);

  // --- Continuous watch tick ---------------------------------------------
  const watchTick = useCallback(async () => {
    // Never interrupt an in-flight question; the user's own request wins.
    // This is also the duplicate-request guard: while one analysis is in
    // flight, every later tick returns immediately instead of queueing a
    // second call for the same scene.
    if (busyRef.current || !watchingRef.current) return;

    // On-device gate: if the phone hasn't moved since the last look, the
    // scene almost certainly hasn't changed, so skip the AI call entirely.
    // See shouldAnalyze() for the rules (and its tests).
    if (
      !shouldAnalyze(consumeMovement(), Date.now() - lastAnalysisAtRef.current, {
        motionThreshold: config.motionThreshold,
        stillRecheckMs: config.stillRecheckMs,
      })
    ) {
      return;
    }

    busyRef.current = true;
    lastAnalysisAtRef.current = Date.now();

    try {
      const base64 = await capture();
      if (!base64) return;

      const result = await analyzeImage(base64, "scene", undefined, recentRef.current);
      // Record against the connection tracker before the mounted/watching
      // guard: the request genuinely succeeded even if we're about to throw
      // its answer away, and counting it as a failure would eventually make
      // the app claim it's offline while it plainly isn't.
      const restored = connectionRef.current.recordSuccess() === "restored";
      if (!mountedRef.current || !watchingRef.current) return;

      if (restored) {
        setCaption(strings.live.connectionRestored);
        await speak(strings.live.connectionRestored);
      }

      if (result.shouldSpeak && result.answer.trim().length > 0) {
        setLastEvent(result);
        setCaption(result.answer);
        remember(result.answer);
        // A hazard cuts off whatever is currently being said (§12: critical
        // alerts have the highest priority) and buzzes, because speech alone
        // loses to traffic noise exactly where hazards are most likely.
        if (result.eventType === "hazard") {
          stopSpeaking();
          hazardPulse();
        }
        await speak(result.answer);
      }
    } catch {
      // Individual watch ticks fail silently: a dropped frame or a
      // rate-limited request shouldn't nag a user who never explicitly asked
      // for anything. But a backend that is down produces the same silence as
      // an empty room, so after several failures in a row say so once.
      // (Errors on an explicit question are always spoken — see askQuestion.)
      const lost = connectionRef.current.recordFailure() === "lost";
      if (lost && mountedRef.current && watchingRef.current) {
        setCaption(strings.live.connectionLost);
        await speak(strings.live.connectionLost);
      }
    } finally {
      busyRef.current = false;
    }
  }, [capture, remember]);

  const startWatching = useCallback(() => {
    if (watchingRef.current) return;
    watchingRef.current = true;
    setIsWatching(true);
    startMotionTracking();
    // Continuous watching is the product (§4), and a blind user never touches
    // the screen to keep it alive — so the display would dim and suspend the
    // loop within seconds. Hold the lock only while actually watching.
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    if (watchTimer.current) clearInterval(watchTimer.current);
    watchTimer.current = setInterval(watchTick, config.watchIntervalMs);
    // Fire once immediately so the user hears something without waiting a
    // full interval. Reset the clock so this first look isn't gated by the
    // motion check.
    lastAnalysisAtRef.current = 0;
    watchTick();
  }, [watchTick]);

  const stopWatching = useCallback(() => {
    watchingRef.current = false;
    setIsWatching(false);
    stopMotionTracking();
    deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
    if (watchTimer.current) {
      clearInterval(watchTimer.current);
      watchTimer.current = null;
    }
  }, []);

  /** Pause the watch in a way that remembers to bring it back. */
  const pauseWatching = useCallback(() => {
    if (!watchingRef.current) return;
    resumeWhenBackRef.current = true;
    stopWatching();
    stopSpeaking();
  }, [stopWatching]);

  /** Undo a pauseWatching(), but only once this screen is actually usable. */
  const resumeIfPaused = useCallback(() => {
    if (!resumeWhenBackRef.current || !isFocusedRef.current) return;
    resumeWhenBackRef.current = false;
    startWatching();
  }, [startWatching]);

  // --- Foreground / background --------------------------------------------
  // A backgrounded app can't use the camera, so every tick would spend a
  // request on a black frame and then trip the offline warning. Pause on the
  // way out and pick up again on the way back.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        resumeIfPaused();
      } else {
        pauseWatching();
      }
    });
    return () => subscription.remove();
  }, [pauseWatching, resumeIfPaused]);

  // --- Screen focus --------------------------------------------------------
  // Opening SOS stops the watch; without this, coming back from it would
  // leave the app permanently and silently doing nothing, which for a blind
  // user is indistinguishable from a crash.
  useEffect(() => {
    const unsubFocus = navigation.addListener("focus", () => {
      isFocusedRef.current = true;
      resumeIfPaused();
    });
    const unsubBlur = navigation.addListener("blur", () => {
      isFocusedRef.current = false;
    });
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation, resumeIfPaused]);

  // --- Permissions + startup ---------------------------------------------
  useEffect(() => {
    mountedRef.current = true;

    (async () => {
      const cameraOk = await ensureCameraPermission();
      if (!cameraOk) {
        setStatus("denied");
        return;
      }
      const micOk = await ensureMicrophonePermission();
      if (!micOk) {
        setStatus("denied");
        return;
      }
      if (!mountedRef.current) return;

      setStatus("idle");
      await speak(strings.live.welcome);
      if (config.autoStartWatch && mountedRef.current) startWatching();
    })();

    return () => {
      mountedRef.current = false;
      if (autoStopTimer.current) clearTimeout(autoStopTimer.current);
      if (watchTimer.current) clearInterval(watchTimer.current);
      watchingRef.current = false;
      // Release the accelerometer subscription too — leaving it running
      // after unmount would drain battery and leak the listener.
      stopMotionTracking();
      deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => {});
      cancelRecording();
      stopSpeaking();
    };
    // startWatching is stable enough for mount-time use; re-running this on
    // its identity would restart permissions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Explicit question flow --------------------------------------------
  async function askQuestion(question: string, mode: AnalyzeMode) {
    setStatus("analyzing");
    setCaption(strings.live.analyzing);

    try {
      const base64 = await capture();
      if (!base64) throw new Error("no-image");

      // An explicit question is never suppressed as a repeat, so no
      // recentlySpoken is sent here.
      const result = await analyzeImage(base64, mode, question || undefined);
      if (!mountedRef.current) return;

      setLastEvent(result);
      setCaption(result.answer);
      remember(result.answer);
      setStatus("idle");
      await speak(result.answer);
    } catch (err) {
      if (!mountedRef.current) return;
      setStatus("idle");
      errorPulse();
      const message = err instanceof ApiError ? err.message : strings.errors.aiFailed;
      setCaption(message);
      await speak(message);
    }
  }

  async function handleTranscript(text: string) {
    const command = parseVoiceCommand(text);

    switch (command.kind) {
      case "stop":
        stopSpeaking();
        resumeWhenBackRef.current = false;
        stopWatching();
        setStatus("idle");
        setCaption(strings.live.watchStopped);
        await speak(strings.live.watchStopped);
        return;

      case "repeat": {
        const last = lastEvent?.answer ?? recentRef.current[recentRef.current.length - 1];
        const line = last ?? strings.live.nothingToRepeat;
        setCaption(line);
        setStatus("idle");
        await speak(line);
        return;
      }

      case "mode": {
        // Modes are one-shot: answer once in that mode, then continuous
        // watching carries on as general scene awareness.
        const announcement = MODE_ANNOUNCEMENTS[command.mode];
        if (announcement) await speak(announcement);
        await askQuestion("", command.mode);
        return;
      }

      case "question":
        await askQuestion(command.text, "scene");
        return;
    }
  }

  async function stopRecordingAndAsk() {
    if (autoStopTimer.current) {
      clearTimeout(autoStopTimer.current);
      autoStopTimer.current = null;
    }
    if (busyRef.current) return;
    busyRef.current = true;

    tapPulse();
    setStatus("transcribing");
    setCaption(strings.live.recordingStopped);

    try {
      const transcript = await stopRecordingAndTranscribe();
      if (!mountedRef.current) return;
      await handleTranscript(transcript);
    } catch (err) {
      if (!mountedRef.current) return;
      setStatus("idle");
      errorPulse();
      const message = err instanceof ApiError ? err.message : strings.errors.aiFailed;
      setCaption(message);
      await speak(message);
    } finally {
      busyRef.current = false;
    }
  }

  async function handlePress() {
    if (status === "listening") {
      await stopRecordingAndAsk();
      return;
    }
    if (busyRef.current || status !== "idle") return;

    // Asking takes over from the watch loop and from anything being spoken.
    stopSpeaking();
    // Buzz first: the tap is confirmed by touch before any audio arrives, so
    // the user knows it registered even mid-sentence or in a loud street.
    tapPulse();
    busyRef.current = true;
    setStatus("listening");
    setCaption(strings.live.tapToStop);
    await speak(strings.live.recordingStarted);

    try {
      await startRecording();
    } catch {
      setStatus("idle");
      busyRef.current = false;
      await speak(strings.errors.microphonePermissionDenied);
      return;
    }
    busyRef.current = false;

    autoStopTimer.current = setTimeout(() => {
      stopRecordingAndAsk();
    }, config.maxRecordingMs);
  }

  /** Long-press toggles continuous watching without needing a voice command. */
  function handleLongPress() {
    if (watchingRef.current) {
      stopSpeaking();
      resumeWhenBackRef.current = false;
      stopWatching();
      setCaption(strings.live.watchStopped);
      speak(strings.live.watchStopped);
    } else {
      startWatching();
      setCaption(strings.live.watchResumed);
      speak(strings.live.watchResumed);
    }
  }

  if (status === "denied") {
    return (
      <View style={styles.center}>
        <Text style={styles.messageText} maxFontSizeMultiplier={2}>
          {strings.errors.cameraPermissionDenied}
        </Text>
      </View>
    );
  }

  const isHazard = lastEvent?.eventType === "hazard";
  const busyIndicator = status === "transcribing" || status === "analyzing";

  return (
    <View style={styles.container}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />

      <Pressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        accessible
        accessibilityRole="button"
        accessibilityLabel={
          status === "listening" ? strings.live.tapToStop : strings.live.tapToAsk
        }
        accessibilityHint={
          isWatching ? strings.live.watching : strings.live.watchStopped
        }
        style={StyleSheet.absoluteFill}
      >
        <View style={styles.overlay}>
          {busyIndicator && <ActivityIndicator size="large" color={colors.accent} />}
          {status === "listening" && <View style={styles.recordingDot} />}

          <View style={[styles.captionBox, isHazard && styles.captionBoxHazard]}>
            <Text
              style={[styles.captionText, isHazard && styles.captionTextHazard]}
              maxFontSizeMultiplier={2}
            >
              {caption}
            </Text>
          </View>
        </View>
      </Pressable>

      <Pressable
        onPress={() => {
          pauseWatching();
          speak(strings.sosEntry.label, { announce: false });
          navigation.navigate("SOS");
        }}
        accessible
        accessibilityRole="button"
        accessibilityLabel={strings.sosEntry.label}
        accessibilityHint={strings.sosEntry.hint}
        style={styles.sosStrip}
      >
        <Text style={styles.sosStripText} maxFontSizeMultiplier={2}>
          {strings.sosEntry.label}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 48,
  },
  recordingDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.danger,
    marginBottom: 16,
  },
  captionBox: {
    backgroundColor: "rgba(0,0,0,0.75)",
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
  },
  captionBoxHazard: {
    backgroundColor: colors.danger,
    borderColor: colors.text,
  },
  captionText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  captionTextHazard: {
    color: colors.dangerText,
  },
  center: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  messageText: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  sosStrip: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 84,
    backgroundColor: colors.danger,
    borderBottomWidth: 3,
    borderBottomColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  sosStripText: {
    color: colors.dangerText,
    fontSize: 20,
    fontWeight: "800",
  },
});
