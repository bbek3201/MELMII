import React from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Pressable, Text, StyleSheet } from "react-native";
import { LiveScreen } from "@/screens/LiveScreen";
import { SOSScreen } from "@/screens/SOSScreen";
import { colors } from "@/constants/colors";
import { speak } from "@/services/tts";

export type RootStackParamList = {
  Live: undefined;
  SOS: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function BackButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        speak("Буцлаа.", { announce: false });
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel="Буцах"
      hitSlop={12}
      style={styles.backButton}
    >
      <Text style={styles.backButtonText}>{"‹ Буцах"}</Text>
    </Pressable>
  );
}

export function RootNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="Live" component={LiveScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="SOS"
          component={SOSScreen}
          options={({ navigation }) => ({
            title: "Тусламж",
            headerLeft: () => <BackButton onPress={() => navigation.goBack()} />,
          })}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  backButton: {
    minWidth: 64,
    minHeight: 44,
    justifyContent: "center",
  },
  backButtonText: {
    color: colors.accent,
    fontSize: 18,
    fontWeight: "700",
  },
});
