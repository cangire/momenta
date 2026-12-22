import { Column, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import { background, fillMaxSize, fillMaxWidth, paddingAll, width } from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";

import type { MomentaWidgetProps } from "./widget-props";

/**
 * Android ana ekran widget'ı (Jetpack Compose; widget'larda desteklenen alt küme: Column, Row, Spacer, Text ve
 * background / padding / fillMax* değiştiricileri). Devam ettiğin 3 şey, yer kalırsa yaklaşanlar.
 * 'widget' yönergesi: ayrı ortamda çalışır; sabitler içeride.
 */
const MomentaWidget = (props: MomentaWidgetProps) => {
  "widget";
  const BG = "#2B0D14";
  const ACCENT = "#FF7A4F";
  const TEXT = "#FBEFEA";
  const MUTED = "#CFA5A3";
  const current = props.current ?? [];
  const upcoming = props.upcoming ?? [];
  const empty = !props.signedIn || (current.length === 0 && upcoming.length === 0);
  const rows = current.length ? current.slice(0, 3) : upcoming.slice(0, 3);

  return (
    <Column verticalArrangement={{ spacedBy: 4 }} modifiers={[fillMaxSize(), background(BG), paddingAll(14)]}>
      <Text color={ACCENT} style={{ fontSize: 11, fontWeight: "800" }}>
        MOMENTA
      </Text>
      {empty ? (
        <Text color={MUTED} maxLines={4} style={{ fontSize: 13 }}>
          {props.signedIn ? props.strings.empty : props.strings.signedOut}
        </Text>
      ) : (
        <Text color={MUTED} style={{ fontSize: 12, fontWeight: "600" }}>
          {current.length ? props.strings.current : props.strings.upcoming}
        </Text>
      )}
      {empty
        ? null
        : rows.map((r) => (
            <Row key={r.id} modifiers={[fillMaxWidth()]}>
              <Text color={TEXT} maxLines={1} overflow="ellipsis" style={{ fontSize: 14, fontWeight: "600" }}>
                {r.title}
              </Text>
              <Spacer modifiers={[width(8)]} />
              <Text color={ACCENT} maxLines={1} style={{ fontSize: 12, fontWeight: "600" }}>
                {r.detail}
              </Text>
            </Row>
          ))}
    </Column>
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
