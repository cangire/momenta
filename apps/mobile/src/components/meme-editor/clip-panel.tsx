import { Image } from "expo-image";
import { Text, View } from "react-native";

import type { Dub } from "@/components/dub-editor";
import { Pressable } from "@/components/pressable";
import { TimedOverlayEditor } from "@/components/timed-overlay-editor";
import { colors } from "@/constants/colors";
import { t } from "@/lib/i18n";

import { OWN_COVERS, YT_COVERS, type Mode } from "./constants";
import { styles } from "./styles";
import { ProLock } from "./tool";
import type { Draft, PatchDraft } from "./use-draft";

/** Kesit ve kendi videonun gelişmiş ayarları (Üretici): zamanlı yazılar ve kapak. */
export function ClipPanel({
  mode,
  pro,
  dub,
  draft,
  patch,
}: {
  mode: Mode;
  pro: boolean;
  dub: Dub | null;
  draft: Draft;
  patch: PatchDraft;
}) {
  return (
    <>
      <View style={styles.proHead}>
        <Text style={styles.section}>{t("editor.advanced")}</Text>
        {!pro ? <ProLock /> : null}
      </View>
      {pro ? (
        <>
          {mode === "own" ? (
            <TimedOverlayEditor
              value={draft.overlays}
              onChange={(overlays) => patch({ overlays })}
              duration={(draft.own?.durationMs ?? 20_000) / 1000}
            />
          ) : null}
          {mode === "own" || dub ? <Text style={styles.rowTitle}>{t("timedOverlay.cover")}</Text> : null}
          {mode === "dub" && dub ? (
            <View style={styles.colors}>
              {YT_COVERS.map((c, i) => (
                <Pressable
                  key={c}
                  onPress={() => patch({ cover: i })}
                  accessibilityLabel={t("common.a11y.coverOption", { n: i + 1 })}
                  accessibilityState={{ selected: draft.cover === i }}
                >
                  <Image
                    source={`https://i.ytimg.com/vi/${dub.youtubeId}/${c}.jpg`}
                    style={[styles.coverThumb, draft.cover === i && styles.thumbOn]}
                    contentFit="cover"
                  />
                </Pressable>
              ))}
            </View>
          ) : mode === "own" ? (
            <View style={styles.colors}>
              {OWN_COVERS.map((f, i) => (
                <Pressable key={f} onPress={() => patch({ cover: i })} style={styles.chip}>
                  <Text style={[styles.chipText, draft.cover === i && { color: colors.accent }]}>
                    {t(
                      i === 0
                        ? "timedOverlay.coverStart"
                        : i === 1
                          ? "timedOverlay.coverMiddle"
                          : "timedOverlay.coverEnd",
                    )}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.muted}>{t("editor.locked")}</Text>
      )}
    </>
  );
}
