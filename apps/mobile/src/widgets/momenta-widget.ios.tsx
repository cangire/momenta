import { HStack, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  padding,
  widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

import type { MomentaWidgetProps } from "./widget-props";

/**
 * iOS ana ekran widget'ı (SwiftUI). Küçük: devam ettiğin ilk şey. Orta: 3 tane. Büyük: 4 tane ve yaklaşan çıkışlar.
 * 'widget' yönergesi: bu fonksiyon ayrı bir ortamda çalışır; dışarıdaki hiçbir değişkene erişemez, sabitler içeride.
 */
const MomentaWidget = (props: MomentaWidgetProps, environment: WidgetEnvironment) => {
  "widget";
  const BG = "#1A080D";
  const ACCENT = "#FF7A4F";
  const TEXT = "#FBEFEA";
  const MUTED = "#CFA5A3";
  const family = environment.widgetFamily;
  const current = props.current ?? [];
  const upcoming = props.upcoming ?? [];
  const rows = family === "systemLarge" ? 4 : 3;

  const brand = <Text modifiers={[font({ weight: "heavy", size: 11 }), foregroundStyle(ACCENT)]}>MOMENTA</Text>;
  const message = (text: string) => (
    <Text modifiers={[font({ size: 13 }), foregroundStyle(MUTED), lineLimit(4)]}>{text}</Text>
  );
  const root = [
    containerBackground(BG, "widget"),
    frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }),
    widgetURL(current.length ? "momenta://library" : "momenta://"),
  ];

  if (!props.signedIn || (current.length === 0 && upcoming.length === 0)) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={root}>
        {brand}
        <Spacer />
        {message(props.signedIn ? props.strings.empty : props.strings.signedOut)}
      </VStack>
    );
  }

  if (family === "systemSmall") {
    const first = current[0] ?? upcoming[0];
    return (
      <VStack alignment="leading" spacing={4} modifiers={root}>
        {brand}
        <Spacer />
        <Text modifiers={[font({ size: 11, weight: "semibold" }), foregroundStyle(MUTED)]}>
          {current[0] ? props.strings.current : props.strings.upcoming}
        </Text>
        <Text modifiers={[font({ size: 16, weight: "bold" }), foregroundStyle(TEXT), lineLimit(3)]}>{first.title}</Text>
        <Text modifiers={[font({ size: 13, weight: "semibold" }), foregroundStyle(ACCENT), lineLimit(1)]}>
          {first.detail}
        </Text>
      </VStack>
    );
  }

  const row = (r: { id: string; title: string; detail: string }) => (
    <HStack key={r.id} spacing={8}>
      <Text modifiers={[font({ size: 14, weight: "semibold" }), foregroundStyle(TEXT), lineLimit(1)]}>{r.title}</Text>
      <Spacer />
      <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(ACCENT), lineLimit(1)]}>
        {r.detail}
      </Text>
    </HStack>
  );

  return (
    <VStack alignment="leading" spacing={6} modifiers={[...root, padding({ all: 2 })]}>
      {brand}
      {current.length ? (
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(MUTED)]}>
          {props.strings.current}
        </Text>
      ) : null}
      {current.slice(0, rows).map(row)}
      {family === "systemLarge" && upcoming.length ? (
        <Text modifiers={[font({ size: 12, weight: "semibold" }), foregroundStyle(MUTED), padding({ top: 6 })]}>
          {props.strings.upcoming}
        </Text>
      ) : null}
      {family === "systemLarge" || current.length === 0 ? upcoming.slice(0, 3).map(row) : null}
      <Spacer />
    </VStack>
  );
};

export default createWidget("MomentaWidget", MomentaWidget, {
  signedIn: false,
  current: [],
  upcoming: [],
  strings: {
    current: "Devam ettiklerin",
    upcoming: "Yaklaşanlar",
    empty: "Momenta'da izlediğin, okuduğun ya da oynadığın bir şeye başla; burada görünsün.",
    signedOut: "Momenta'ya giriş yap.",
  },
});
