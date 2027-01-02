import * as ImagePicker from "expo-image-picker";
import { ScrollView, Text, View } from "react-native";

import { Pressable } from "@/components/pressable";
import { cutoutAvailable } from "@/lib/cutout";
import { BADGES } from "@/lib/editor-presets";
import { t } from "@/lib/i18n";
import { BUBBLES } from "@/lib/meme-fx";

import { AdvancedPanel } from "./advanced-panel";
import { STICKERS } from "./constants";
import { CutoutBox, type useCutouts } from "./cutout-box";
import { LayerPanel } from "./layer-panel";
import { styles } from "./styles";
import { ProLock, Tool } from "./tool";
import type { Layers } from "./use-layers";
import type { Look } from "./use-look";

/** Anlık düzenleme araçları: yazı, fotoğraf, kesme, çıkartma, rozet, balon ve seçili katmanın ayarları. */
export function LayerTools({
  cutouts,
  canvas,
  look,
  pro,
  blank,
  onError,
  onShareStory,
}: {
  /** Ekranda tutulur: sekme değişince kesilenler ve süren iş kaybolmasın. */
  cutouts: ReturnType<typeof useCutouts>;
  canvas: Layers;
  look: Look;
  pro: boolean;
  /** Düz zeminli şablon: görsel yok, kırpma gösterilmez. */
  blank: boolean;
  onError: (message: string | null) => void;
  onShareStory: () => void;
}) {
  /** Üretici değilse nedenini söyler. */
  const allowed = () => {
    if (!pro) onError(t("editor.locked"));
    return pro;
  };

  function addBadge(label: string, color: string) {
    if (allowed()) canvas.add({ kind: "text", text: label, boxed: true, color, size: 0.06, y: 0.15 });
  }
  async function addPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsEditing: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    canvas.add({ kind: "image", uri: a.uri, aspect: a.width && a.height ? a.width / a.height : 1, size: 0.35 });
  }
  /** Galeriden fotoğraf seç, içindeki kişiyi / nesneyi kesip tuvale koy. */
  async function pickCutout() {
    if (!allowed()) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    if (result.canceled || !result.assets[0]) return;
    const made = await cutouts.cut(result.assets[0].uri);
    if (made) canvas.addCutout(made);
  }
  /** Tuvaldeki fotoğraf katmanının arka planını sil (yeri ve açısı aynı kalır). */
  async function cutCurrent() {
    if (!allowed() || !canvas.current?.uri) return;
    const { id, uri } = canvas.current;
    const made = await cutouts.cut(uri);
    if (!made) return;
    const { plain, outlined, aspect } = made;
    canvas.patch(id, { uri: outlined, cutout: { plain, outlined }, aspect, round: false });
  }

  return (
    <>
      <View style={styles.tools}>
        <Tool
          icon="text"
          label={t("memeNew.toolText")}
          onPress={() => {
            const id = canvas.add({ kind: "text", text: t("memeNew.text"), size: 0.09 });
            canvas.setEditing(id);
          }}
        />
        <Tool icon="reorder-two-outline" label={t("memeNew.toolClassic")} onPress={canvas.addClassic} />
        <Tool icon="person-circle-outline" label={t("memeNew.toolPhoto")} onPress={addPhoto} />
      </View>
      {cutoutAvailable ? (
        <CutoutBox
          saved={cutouts.saved}
          busy={cutouts.busy}
          locked={!pro}
          onPick={pickCutout}
          onAdd={canvas.addCutout}
          onRemove={cutouts.remove}
        />
      ) : null}
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stickers}
      >
        {STICKERS.map((e) => (
          <Pressable key={e} onPress={() => canvas.add({ kind: "sticker", text: e, size: 0.16 })} hitSlop={4}>
            <Text style={styles.sticker}>{e}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stickers}
      >
        {BADGES.map((b) => (
          <Pressable
            key={b.label}
            onPress={() => addBadge(t(b.label), b.color)}
            style={[styles.badge, { backgroundColor: b.color }, !pro && styles.dim]}
          >
            <Text
              style={[styles.badgeText, { color: b.color === "#ffffff" || b.color === "#facc15" ? "#000" : "#fff" }]}
            >
              {t(b.label)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Text style={styles.rowTitle}>{t("memeFx.bubbles")}</Text>
      <ScrollView
        horizontal
        scrollsToTop={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stickers}
      >
        {BUBBLES.map((b) => (
          <Pressable
            key={b.key}
            onPress={() =>
              canvas.add({
                kind: "bubble",
                bubble: b.key,
                shape: b.shape,
                text: t(b.label),
                size: 0.075,
                y: 0.25,
                anim: "pulse",
              })
            }
            style={[styles.bubbleChip, { backgroundColor: b.color }]}
          >
            <Text style={styles.bubbleChipText}>{t(b.label)}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {canvas.current ? (
        <LayerPanel
          current={canvas.current}
          pro={pro}
          update={(p) => canvas.patch(canvas.current!.id, p)}
          bringFront={canvas.bringFront}
          removeCurrent={() => canvas.remove(canvas.current!.id)}
          onCut={cutoutAvailable ? cutCurrent : undefined}
          cutting={cutouts.busy}
        />
      ) : (
        <Text style={styles.muted}>{t("memeNew.hint")}</Text>
      )}

      <View style={styles.proHead}>
        <Text style={styles.section}>{t("editor.advanced")}</Text>
        {!pro ? <ProLock /> : null}
      </View>
      {pro ? (
        <AdvancedPanel
          blank={blank}
          filter={look.filter}
          setFilter={look.setFilter}
          crop={look.crop}
          setCrop={look.setCrop}
          setRegion={look.setRegion}
          frame={look.frame}
          setFrame={look.setFrame}
          shareStory={onShareStory}
        />
      ) : null}
    </>
  );
}
