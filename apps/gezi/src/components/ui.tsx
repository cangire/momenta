import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";

import { SCENES } from "@/data/scenes";
import { HEADING, useColors } from "@/lib/theme";

type Kind = "body" | "muted" | "small" | "label" | "h1" | "h2" | "accent" | "ok";

export function T({
  kind = "body",
  style,
  children,
}: {
  kind?: Kind;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
}) {
  const c = useColors();
  const color =
    kind === "muted" || kind === "small" ? c.muted : kind === "accent" ? c.accent : kind === "ok" ? c.ok : c.ink;
  const heading = kind === "h1" || kind === "h2";
  return (
    <Text
      style={[text[kind], { color }, heading && { fontFamily: HEADING }, style]}
      accessibilityRole={heading ? "header" : undefined}
    >
      {children}
    </Text>
  );
}

export function Screen({ children, top = true }: { children: ReactNode; top?: boolean }) {
  const c = useColors();
  return (
    <SafeAreaView edges={top ? ["top"] : []} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.surface }, style]}>{children}</View>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

interface ButtonProps {
  title: string;
  onPress: () => void;
  ghost?: boolean;
  disabled?: boolean;
}
export function Button({ title, onPress, ghost, disabled }: ButtonProps) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        ghost ? { borderWidth: 1, borderColor: c.line } : { backgroundColor: c.fill },
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      <Text style={[styles.buttonText, { color: ghost ? c.ink : c.onFill }]}>{title}</Text>
    </Pressable>
  );
}

/** Küçük düğme; ekranda simge, ekran okuyucuda `label` okunur. */
export function Mini({
  text: t,
  label,
  onPress,
  disabled,
}: {
  text: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.mini, { borderColor: c.line }, (pressed || disabled) && { opacity: 0.4 }]}
    >
      <Text style={{ color: c.ink, fontSize: 17, fontWeight: "700" }}>{t}</Text>
    </Pressable>
  );
}

export function Chips<V extends string | number>(props: {
  options: readonly { value: V; label: string }[];
  selected: readonly V[];
  onPress: (v: V) => void;
  multiple?: boolean;
  /** Tek satır, yana kaydırılır */
  nowrap?: boolean;
}) {
  const c = useColors();
  const chips = (
    <View style={[styles.chips, props.nowrap && { flexWrap: "nowrap" }]}>
      {props.options.map((o) => {
        const on = props.selected.includes(o.value);
        return (
          <Pressable
            key={o.value}
            accessibilityRole={props.multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on }}
            aria-checked={on}
            onPress={() => props.onPress(o.value)}
            style={[styles.chip, { borderColor: on ? c.fill : c.line, backgroundColor: on ? c.fill : "transparent" }]}
          >
            <Text style={{ color: on ? c.onFill : c.ink, fontSize: 15, fontWeight: "600" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  if (!props.nowrap) return chips;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {chips}
    </ScrollView>
  );
}

export function Stepper(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const { label, value, min, max, onChange } = props;
  return (
    <Row>
      <T style={{ flex: 1 }}>{label}</T>
      <Mini text="−" label={`${label} azalt`} disabled={value <= min} onPress={() => onChange(value - 1)} />
      <T kind="label" style={{ minWidth: 28, textAlign: "center" }}>
        {value}
      </T>
      <Mini text="+" label={`${label} artır`} disabled={value >= max} onPress={() => onChange(value + 1)} />
    </Row>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T kind="muted">{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        style={[styles.input, { color: c.ink, borderColor: c.line, backgroundColor: c.surface }]}
      />
    </View>
  );
}

export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Pencereyi kapat" />
        <View style={[styles.sheet, { backgroundColor: c.bg }]}>
          <ScrollView contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
            <Row>
              <T kind="h2" style={{ flex: 1 }}>
                {title}
              </T>
              <Mini text="×" label="Kapat" onPress={onClose} />
            </Row>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Şehir çizimi. Degrade kimliği şehre özel yapılır: web'de aynı kimlik bütün çizimleri tek renge boyuyordu. */
export function CityArt({ id, height }: { id: string | null; height: number }) {
  const key = id && SCENES[id] ? id : "bos";
  const xml = SCENES[key].replace('id="g"', `id="g-${key}"`).replaceAll("url(#g)", `url(#g-${key})`);
  return (
    <View style={{ height, overflow: "hidden" }} aria-hidden>
      <SvgXml xml={xml} width="100%" height="100%" preserveAspectRatio="xMidYMax slice" />
    </View>
  );
}

const text = StyleSheet.create({
  body: { fontSize: 16, lineHeight: 22 },
  muted: { fontSize: 15, lineHeight: 21 },
  small: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 16, lineHeight: 22, fontWeight: "700" },
  accent: { fontSize: 15, lineHeight: 21, fontWeight: "700" },
  ok: { fontSize: 15, lineHeight: 21, fontWeight: "700" },
  h1: { fontSize: 30, lineHeight: 36 },
  h2: { fontSize: 21, lineHeight: 27 },
});

const styles = StyleSheet.create({
  screen: { padding: 16, paddingBottom: 40, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  card: { borderRadius: 16, padding: 14, gap: 8, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  button: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { fontSize: 16, fontWeight: "700" },
  mini: { minWidth: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14, justifyContent: "center" },
  input: { borderWidth: 1, borderRadius: 12, fontSize: 16, paddingHorizontal: 14, paddingVertical: 12 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    paddingBottom: 34,
    maxHeight: "88%",
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
});
