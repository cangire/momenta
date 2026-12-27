import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { MENU_CLOSE_MS, useConfirmMenu } from "@/components/confirm-menu";
import { GroupCover } from "@/components/group-cover";
import { MediaSearchSheet } from "@/components/media-link-picker";
import { Pressable } from "@/components/pressable";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { setGroupCover, uploadGroupPhoto } from "@/lib/group-photo";
import type { GroupSummary } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { isMessagingRestricted } from "@/lib/message-reports";
import { logError } from "@/lib/report-error";

/** Depo sınırıyla aynı. */
const MAX_BYTES = 3 * 1024 * 1024;

/** Grup bilgisinde görsel: kurucu ve yönetici seçer, değiştirir, kaldırır; diğer üyeler fotoğrafı şikâyet edebilir. */
export function GroupPhotoEditor({
  group,
  userId,
  onChanged,
}: {
  group: GroupSummary;
  userId: string;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { openItems, menu } = useConfirmMenu();
  const canEdit = group.role !== "member";
  const chosen = !!group.photo || !!group.cover;
  const old = group.photo?.path;

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job();
      await onChanged();
    } catch (e) {
      logError(e, "groupPhoto.save");
      setError(t(isMessagingRestricted(e) ? "groupPhoto.restricted" : "groupPhoto.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    const image = result.canceled ? null : result.assets[0];
    if (!image) return;
    if ((image.fileSize ?? 0) > MAX_BYTES) return setError(t("groupPhoto.tooBig"));
    await run(() =>
      uploadGroupPhoto(group.id, userId, { uri: image.uri, mimeType: image.mimeType ?? "image/jpeg" }, old),
    );
  }

  const choose = () =>
    openItems(t("groupPhoto.title"), [
      // Menü kapanmadan ikinci pencere iPhone'da açılmıyor.
      {
        label: t("groupPhoto.fromGallery"),
        icon: "image-outline",
        onPress: () => void setTimeout(() => void pickPhoto(), MENU_CLOSE_MS),
      },
      {
        label: t("groupPhoto.fromTitle"),
        icon: "film-outline",
        onPress: () => void setTimeout(() => setSearching(true), MENU_CLOSE_MS),
      },
      ...(chosen
        ? [
            {
              label: t("groupPhoto.remove"),
              icon: "trash-outline" as const,
              destructive: true,
              onPress: () => void run(() => setGroupCover(group.id, undefined, old)),
            },
          ]
        : []),
    ]);

  return (
    <View style={styles.box}>
      <Pressable
        onPress={choose}
        disabled={!canEdit || busy}
        accessibilityRole={canEdit ? "button" : "image"}
        accessibilityLabel={t(canEdit ? "groupPhoto.change" : "groupPhoto.title")}
      >
        <GroupCover group={group} width={88} />
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : canEdit ? (
          <View style={styles.camera}>
            <Ionicons name="camera" size={15} color={colors.text} />
          </View>
        ) : null}
      </Pressable>
      {canEdit && !chosen ? <Text style={styles.hint}>{t("groupPhoto.hint")}</Text> : null}
      {group.photo && !group.photo.mine ? (
        <Pressable onPress={() => setReporting(true)} hitSlop={8} accessibilityRole="button">
          <Text style={styles.report}>{t("groupPhoto.report")}</Text>
        </Pressable>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {menu}
      {searching ? (
        <MediaSearchSheet
          title={t("groupPhoto.fromTitle")}
          onClose={() => setSearching(false)}
          onPick={(m) => {
            setSearching(false);
            void run(() => setGroupCover(group.id, m.id, old));
          }}
        />
      ) : null}
      {reporting ? (
        <ReportSheet
          visible
          onClose={() => setReporting(false)}
          targetType="group_photo"
          targetId={group.id}
          title={t("groupPhoto.report")}
          note={t("groupPhoto.reportNote")}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", gap: 8, marginBottom: 8 },
  camera: {
    position: "absolute",
    right: -8,
    bottom: -8,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.bg,
    backgroundColor: colors.accentFill,
    alignItems: "center",
    justifyContent: "center",
  },
  busy: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  hint: { color: colors.textMuted, fontSize: 13, textAlign: "center", marginTop: 4 },
  report: { color: colors.textMuted, fontSize: 13, textDecorationLine: "underline" },
  error: { color: colors.danger, fontSize: 13, textAlign: "center" },
});
