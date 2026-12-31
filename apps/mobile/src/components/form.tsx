import type { ComponentRef, Ref } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, type TextInputProps } from "react-native";

import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { themeMode } from "@/lib/theme";

export function TextField(props: TextInputProps & { ref?: Ref<ComponentRef<typeof TextInput>> }) {
  return (
    <TextInput
      placeholderTextColor={colors.textMuted}
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      style={[styles.input, props.style]}
    />
  );
}

// Gecede ana düğme parlak vurgu renginde, yazısı zemin rengi.
const ON_PRIMARY = themeMode === "night" ? colors.bg : colors.text;

interface ButtonProps {
  testID?: string;
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "ghost";
}

export function Button({ testID, title, onPress, loading, disabled = false, variant = "primary" }: ButtonProps) {
  const primary = variant === "primary";
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={loading || disabled}
      accessibilityState={{ disabled: loading || disabled, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.ghost,
        (pressed || loading) && { opacity: 0.7 },
        disabled && { opacity: 0.5 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? ON_PRIMARY : colors.text} />
      ) : (
        <Text style={[styles.buttonText, !primary && { color: colors.textMuted }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return <Text style={styles.error}>{children}</Text>;
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  button: { borderRadius: 12, paddingVertical: 15, alignItems: "center" },
  primary: { backgroundColor: themeMode === "night" ? colors.accent : colors.accentFill },
  ghost: { backgroundColor: "transparent" },
  buttonText: { color: ON_PRIMARY, fontSize: 16, fontWeight: "700" },
  error: { color: colors.danger, fontSize: 14 },
});
