import { lazy, Suspense, type ComponentProps } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { colors } from "@/constants/colors";

// expo-video'yu içe aktaran bileşenler yalnızca ihtiyaç anında (ve `videoAvailable` iken) yüklenir; eski derlemede
// modül yokken içe aktarmak uygulamayı çökertirdi.
const Player = lazy(() => import("@/components/own-video-dub").then((m) => ({ default: m.OwnVideoDubPlayer })));
const Editor = lazy(() => import("@/components/own-video-dub").then((m) => ({ default: m.OwnVideoDubEditor })));

type PlayerProps = ComponentProps<typeof import("@/components/own-video-dub").OwnVideoDubPlayer>;
type EditorProps = ComponentProps<typeof import("@/components/own-video-dub").OwnVideoDubEditor>;

const Loading = () => (
  <View style={styles.loading}>
    <ActivityIndicator color={colors.accent} />
  </View>
);

export function LazyOwnVideoPlayer(props: PlayerProps) {
  return (
    <Suspense fallback={<Loading />}>
      <Player {...props} />
    </Suspense>
  );
}

export function LazyOwnVideoEditor(props: EditorProps) {
  return (
    <Suspense fallback={<Loading />}>
      <Editor {...props} />
    </Suspense>
  );
}

const styles = StyleSheet.create({
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", minHeight: 60 },
});
