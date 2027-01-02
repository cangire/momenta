import Ionicons from "@expo/vector-icons/Ionicons";
import type { FeedItem } from "@momenta/shared";
import { useState } from "react";
import { Alert, StyleSheet } from "react-native";

import { ActionMenu } from "@/components/action-menu";
import { Pressable } from "@/components/pressable";
import { ReportSheet } from "@/components/report-sheet";
import { colors } from "@/constants/colors";
import { markBlocked } from "@/lib/blocked-store";
import { t } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { blockUser } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

type Target = { type: "meme" | "post" | "creation" | "user"; id: string };

/** Kartın şikâyet hedefi: içeriğin kendisi biliniyorsa o, değilse paylaşan kişi. */
export function reportTarget(item: FeedItem): Target {
  if (item.kind === "meme" && item.meme?.id) return { type: "meme", id: item.meme.id };
  if (item.kind === "post" && item.post?.id) return { type: "post", id: item.post.id };
  if (item.kind === "creation" && item.creation?.id) return { type: "creation", id: item.creation.id };
  return { type: "user", id: item.user.id };
}

/**
 * Akış kartının "⋯" menüsü: içeriği şikâyet et ya da paylaşanı engelle (Apple 1.2: her paylaşımdan şikâyet ve
 * engelleme). Engellenince kişinin paylaşımları akıştan anında kalkar; engelleme bize de şikâyet olarak düşer.
 */
export function FeedCardMenu({ item, onImage = false }: { item: FeedItem; onImage?: boolean }) {
  const { session } = useAuth();
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const myId = session?.user.id;
  if (!myId || item.user.id === myId) return null;
  const name = item.user.displayName ?? item.user.username;
  const target = reportTarget(item);

  function block() {
    Alert.alert(t("userScreen.blockTitle", { name }), t("feedMenu.blockBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("userScreen.block"),
        style: "destructive",
        onPress: () => {
          markBlocked(item.user.id);
          blockUser(myId!, item.user.id).catch((e) => logError(e, "feed.block"));
        },
      },
    ]);
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={10}
        style={[styles.button, onImage && styles.onImage]}
        accessibilityRole="button"
        accessibilityLabel={t("feedMenu.more")}
        testID="feed-card-menu"
      >
        <Ionicons name="ellipsis-horizontal" size={18} color={onImage ? colors.onImage : colors.textMuted} />
      </Pressable>
      <ActionMenu
        title={open ? name : null}
        onClose={() => setOpen(false)}
        items={[
          {
            label: t("feedMenu.report"),
            icon: "flag-outline",
            onPress: () => {
              setOpen(false);
              setReporting(true);
            },
          },
          {
            label: t("feedMenu.block", { name }),
            icon: "ban-outline",
            destructive: true,
            onPress: () => {
              setOpen(false);
              block();
            },
          },
        ]}
      />
      <ReportSheet
        visible={reporting}
        onClose={() => setReporting(false)}
        targetType={target.type}
        targetId={target.id}
        title={t("feedMenu.report")}
      />
    </>
  );
}

const styles = StyleSheet.create({
  // Kapağın üstünde her görselde seçilsin.
  onImage: { backgroundColor: "rgba(0,0,0,0.7)", borderRadius: 999 },
  button: { position: "absolute", top: 8, right: 8, padding: 6, zIndex: 2 },
});
