import Ionicons from "@expo/vector-icons/Ionicons";
import { ScrollView, Text, View } from "react-native";

import { TextField } from "@/components/form";
import { TEXT_COLORS, type MemeLayer } from "@/components/meme-canvas";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { FONT_KEYS } from "@/lib/editor-presets";
import { t } from "@/lib/i18n";
import { ANIMS, BUBBLE_COLORS, BUBBLE_SHAPES, BUBBLES } from "@/lib/meme-fx";

import { styles } from "./styles";
import { ProLock, Tool } from "./tool";

export function LayerPanel({
  current,
  pro,
  update,
  bringFront,
  removeCurrent,
  onCut,
  cutting = false,
}: {
  current: MemeLayer;
  pro: boolean;
  update: (patch: Partial<MemeLayer>) => void;
  bringFront: () => void;
  removeCurrent: () => void;
  /** Fotoğrafın arka planını sil; cihaz desteklemiyorsa verilmez. */
  onCut?: () => void;
  cutting?: boolean;
}) {
  return (
    <View style={styles.panel}>
      {current.kind === "bubble" ? (
        <>
          <TextField
            value={current.text ?? ""}
            onChangeText={(v) => update({ text: v })}
            placeholder={t("memeNew.text")}
            maxLength={60}
          />
          <Text style={styles.rowTitle}>{t("memeFx.shape")}</Text>
          <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colors}>
            {BUBBLE_SHAPES.map((sh) => (
              <Pressable key={sh.key} onPress={() => update({ shape: sh.key })} style={styles.chip}>
                <Text style={[styles.chipText, (current.shape ?? "speech") === sh.key && { color: colors.accent }]}>
                  <Ionicons name={sh.icon as keyof typeof Ionicons.glyphMap} size={13} /> {t(`memeFx.shapes.${sh.key}`)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <View style={styles.colors}>
            {BUBBLE_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => update({ color: c })}
                style={[
                  styles.swatch,
                  { backgroundColor: c },
                  (current.color ?? BUBBLES.find((b) => b.key === current.bubble)?.color) === c && styles.swatchOn,
                ]}
              />
            ))}
          </View>
        </>
      ) : null}
      {current.kind !== "image" ? (
        <>
          <View style={styles.titleRow}>
            <Text style={styles.rowTitle}>{t("memeFx.anim")}</Text>
            {!pro ? <ProLock /> : null}
          </View>
          <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colors}>
            <Pressable onPress={() => update({ anim: undefined })} style={styles.chip}>
              <Text style={[styles.chipText, !current.anim && { color: colors.accent }]}>{t("memeFx.animNone")}</Text>
            </Pressable>
            {ANIMS.map((a) => (
              <Pressable
                key={a.key}
                testID={`anim-${a.key}`}
                // Animasyonlu katman Üretici'de; kilit rozetine basınca üyelik sayfası açılır.
                onPress={() => (pro ? update({ anim: a.key }) : null)}
                style={[styles.chip, !pro && { opacity: 0.45 }]}
              >
                <Text style={[styles.chipText, current.anim === a.key && { color: colors.accent }]}>
                  {t(`memeFx.anims.${a.key}`)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          {current.anim ? <Text style={styles.mutedSmall}>{t("memeFx.animNote")}</Text> : null}
        </>
      ) : null}
      {current.kind === "text" ? (
        <>
          <TextField
            value={current.text ?? ""}
            onChangeText={(v) => update({ text: v })}
            placeholder={t("memeNew.text")}
            maxLength={140}
            multiline
          />
          <View style={styles.colors}>
            {TEXT_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => update({ color: c })}
                style={[styles.swatch, { backgroundColor: c }, (current.color ?? "#ffffff") === c && styles.swatchOn]}
              />
            ))}
            <Pressable onPress={() => update({ boxed: !current.boxed })} style={styles.chip}>
              <Text style={[styles.chipText, current.boxed && { color: colors.accent }]}>{t("memeNew.box")}</Text>
            </Pressable>
          </View>
          {pro ? (
            <>
              <ScrollView horizontal scrollsToTop={false} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.colors}>
                {FONT_KEYS.map((f) => (
                  <Pressable key={f} onPress={() => update({ font: f })} style={styles.chip}>
                    <Text style={[styles.chipText, (current.font ?? "default") === f && { color: colors.accent }]}>
                      {t(`editor.fonts.${f}`)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <View style={styles.colors}>
                {(["left", "center", "right"] as const).map((a) => (
                  <Pressable key={a} onPress={() => update({ align: a })} style={styles.chip} hitSlop={4}>
                    <Text style={[styles.chipText, (current.align ?? "center") === a && { color: colors.accent }]}>
                      {a === "left" ? "⇤" : a === "right" ? "⇥" : "↔"}
                    </Text>
                  </Pressable>
                ))}
                {[1, 0.75, 0.5].map((o) => (
                  <Pressable key={o} onPress={() => update({ opacity: o })} style={styles.chip}>
                    <Text style={[styles.chipText, (current.opacity ?? 1) === o && { color: colors.accent }]}>
                      %{Math.round(o * 100)}
                    </Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => update({ outline: current.outline === false })} style={styles.chip}>
                  <Text style={[styles.chipText, current.outline !== false && { color: colors.accent }]}>
                    {t("editor.outline")}
                  </Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </>
      ) : null}
      {current.kind === "image" && current.cutout ? (
        <Pressable
          onPress={() => {
            const { plain, outlined } = current.cutout!;
            update({ uri: current.uri === outlined ? plain : outlined });
          }}
          accessibilityState={{ selected: current.uri === current.cutout.outlined }}
          style={styles.chip}
        >
          <Text style={[styles.chipText, current.uri === current.cutout.outlined && { color: colors.accent }]}>
            {t("cutout.edge")}
          </Text>
        </Pressable>
      ) : current.kind === "image" ? (
        <View style={styles.colors}>
          <Pressable onPress={() => update({ round: !current.round })} style={styles.chip}>
            <Text style={[styles.chipText, current.round && { color: colors.accent }]}>{t("memeNew.roundCrop")}</Text>
          </Pressable>
          {onCut ? (
            <Pressable onPress={onCut} disabled={cutting} style={[styles.chip, (!pro || cutting) && styles.dim]}>
              <Text style={styles.chipText}>
                <Ionicons name="cut-outline" size={13} /> {t(cutting ? "cutout.cutting" : "cutout.remove")}
              </Text>
            </Pressable>
          ) : null}
          {onCut && !pro ? <ProLock /> : null}
        </View>
      ) : null}
      <View style={styles.tools}>
        {/* Büyütme / döndürme tuşları yerine tuvalde iki parmak ya da katmanın köşesindeki tutamaç. */}
        <Tool icon="layers-outline" label={t("memeNew.bringFront")} onPress={bringFront} />
        <Tool icon="trash-outline" label={t("common.delete")} onPress={removeCurrent} danger />
      </View>
    </View>
  );
}
