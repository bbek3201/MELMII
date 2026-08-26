import React, { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import * as SMS from "expo-sms";
import { ScreenContainer } from "@/components/ScreenContainer";
import { BigButton } from "@/components/BigButton";
import { colors } from "@/constants/colors";
import { strings } from "@/constants/strings";
import { config } from "@/constants/config";
import { speak } from "@/services/tts";
import { ensureLocationPermission } from "@/services/permissions";
import { getCurrentLocationIfGranted, toMapsLink } from "@/services/location";

const CONFIRM_WINDOW_MS = 6000;

export function SOSScreen() {
  const [confirming, setConfirming] = useState(false);
  const [statusText, setStatusText] = useState<string>(strings.sos.confirmPrompt);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    speak(strings.sos.confirmPrompt);
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    };
  }, []);

  function armConfirmation() {
    setConfirming(true);
    speak(strings.sos.confirmPrompt);
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    confirmTimer.current = setTimeout(() => {
      setConfirming(false);
    }, CONFIRM_WINDOW_MS);
  }

  async function triggerSos() {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirming(false);
    setStatusText(strings.sos.calling);
    await speak(strings.sos.calling);

    // Location permission is requested here, only after the user explicitly
    // confirmed SOS twice — never proactively.
    const locationGranted = await ensureLocationPermission();
    const location = locationGranted ? await getCurrentLocationIfGranted() : null;

    let message = config.sosSmsMessage;
    if (location) {
      message += ` ${toMapsLink(location)}`;
    }

    const isSmsAvailable = await SMS.isAvailableAsync();
    if (isSmsAvailable) {
      try {
        await SMS.sendSMSAsync([config.sosPhoneNumber], message);
        setStatusText(strings.sos.smsSent);
        await speak(
          location ? `${strings.sos.smsSent} ${strings.sos.locationIncluded}` : strings.sos.smsSent
        );
      } catch {
        setStatusText(strings.sos.smsFailed);
        await speak(strings.sos.smsFailed);
      }
    }

    await Linking.openURL(`tel:${config.sosPhoneNumber}`);
  }

  function handlePress() {
    if (confirming) {
      triggerSos();
    } else {
      armConfirmation();
    }
  }

  function handleCancel() {
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
    setConfirming(false);
    setStatusText(strings.sos.cancelled);
    speak(strings.sos.cancelled);
  }

  return (
    <ScreenContainer>
      <View style={styles.content}>
        <Text style={styles.statusText} maxFontSizeMultiplier={2}>
          {statusText}
        </Text>

        <BigButton
          label={confirming ? "Баталгаажуулах" : strings.sosEntry.label}
          hint={strings.sosEntry.hint}
          speech={confirming ? strings.sos.confirmPrompt : strings.sosEntry.label}
          onPress={handlePress}
          variant="danger"
        />

        {confirming && (
          <BigButton
            label="Цуцлах"
            hint="Тусламж дуудахыг цуцлана."
            speech="Цуцлах"
            onPress={handleCancel}
          />
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: "center",
  },
  statusText: {
    color: colors.text,
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 32,
  },
});
