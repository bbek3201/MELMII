import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "@/constants/colors";
import { speak } from "@/services/tts";

interface BigButtonProps {
  label: string;
  hint?: string;
  /**
   * Short phrase spoken in MELMII's own Mongolian voice on activation (e.g.
   * "Унших горим."). React Native has no cross-platform "screen reader
   * focus" event to hook into (confirmed against RN's own source/types —
   * `onAccessibilityFocus` does not exist), so focus announcements rely on
   * VoiceOver/TalkBack reading `accessibilityLabel`/`accessibilityHint`
   * themselves in the OS's own screen-reader voice. This `speech` fires on
   * activation (a screen-reader double-tap or a direct tap) and is always
   * spoken in Mongolian by MELMII, regardless of the device's screen-reader
   * language.
   */
  speech: string;
  onPress: () => void;
  variant?: "default" | "danger";
  testID?: string;
}

export function BigButton({
  label,
  hint,
  speech,
  onPress,
  variant = "default",
  testID,
}: BigButtonProps) {
  const isDanger = variant === "danger";

  return (
    <Pressable
      testID={testID}
      onPress={() => {
        speak(speech, { announce: false });
        onPress();
      }}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={8}
      style={({ pressed }) => [
        styles.button,
        isDanger ? styles.dangerButton : styles.defaultButton,
        pressed && styles.pressed,
      ]}
    >
      <View pointerEvents="none">
        <Text
          style={[styles.label, isDanger ? styles.dangerLabel : styles.defaultLabel]}
          maxFontSizeMultiplier={2}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 96,
    borderRadius: 16,
    borderWidth: 3,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 20,
    paddingHorizontal: 16,
    marginVertical: 10,
  },
  defaultButton: {
    backgroundColor: colors.accent,
    borderColor: colors.border,
  },
  dangerButton: {
    backgroundColor: colors.danger,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.75,
  },
  label: {
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
  },
  defaultLabel: {
    color: colors.accentText,
  },
  dangerLabel: {
    color: colors.dangerText,
  },
});
