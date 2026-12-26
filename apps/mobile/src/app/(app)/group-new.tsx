import Ionicons from "@expo/vector-icons/Ionicons";
import type { UserSummary } from "@momenta/shared";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pressable } from "@/components/pressable";
import { t } from "@/lib/i18n";
import { Button, ErrorText, TextField } from "@/components/form";
import { FriendPicker } from "@/components/friend-picker";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { createGroup, getMyGroups, type GroupSummary } from "@/lib/groups";
import { listMutuals } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

/**
 * Grup sohbeti kur: isteğe bağlı bir konu (içerik ya da liste), ad, arkadaşlar.
 * Arkadaş seçmeden de kurulur: grup açılınca bağlantıyla davet edilir. Bu konu için zaten grubun varsa önce onlar gösterilir.
 */
export default function NewGroupScreen() {
  const { mediaId, listId, title } = useLocalSearchParams<{ mediaId?: string; listId?: string; title?: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [name, setName] = useState(title ? t("groupNew.defaultName", { title }) : "");
  const [friends, setFriends] = useState<UserSummary[] | null>(null);
  const [existing, setExisting] = useState<GroupSummary[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!myId) return;
    let cancelled = false;
    Promise.all([listMutuals(myId).catch(() => []), getMyGroups().catch(() => [])]).then(([f, groups]) => {
      if (cancelled) return;
      setFriends(f);
      setExisting(groups.filter((g) => (mediaId && g.media?.id === mediaId) || (listId && g.list?.id === listId)));
    });
    return () => {
      cancelled = true;
    };
  }, [myId, mediaId, listId]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function create() {
    if (!name.trim()) {
      setError(t("groupNew.nameRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const id = await createGroup({ name, mediaId, listId, memberIds: [...picked] });
      router.replace({ pathname: "/group/[id]", params: { id } });
    } catch {
      setError(t("groupNew.createFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      {friends === null ? (
        <ActivityIndicator color={colors.accent} style={styles.spinner} />
      ) : (
        <FriendPicker
          friends={friends}
          picked={picked}
          onToggle={toggle}
          header={
            <View style={styles.header}>
              {existing.length > 0 ? (
                <View style={styles.existing}>
                  <Text style={styles.label}>{t("groupNew.existing")}</Text>
                  {existing.map((g) => (
                    <Link key={g.id} href={{ pathname: "/group/[id]", params: { id: g.id } }} asChild>
                      <Pressable style={styles.existingRow}>
                        <Ionicons name="chatbubbles" size={18} color={colors.accent} />
                        <Text style={styles.existingName} numberOfLines={1}>
                          {g.name}
                        </Text>
                        <Text style={styles.muted}>{t("groupsList.members", { count: g.memberCount })}</Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </Pressable>
                    </Link>
                  ))}
                </View>
              ) : null}
              {title ? (
                <Text style={styles.topic}>
                  {t("groupNew.topic")} <Text style={styles.topicTitle}>{title}</Text>
                </Text>
              ) : null}
              <Text style={styles.label}>{t("groupNew.groupName")}</Text>
              <TextField
                placeholder={t("groupNew.namePlaceholder")}
                value={name}
                onChangeText={setName}
                maxLength={80}
              />
              <Text style={styles.label}>{t("groupNew.who")}</Text>
              <Text style={styles.muted}>{t("groupNew.inviteHint")}</Text>
            </View>
          }
        />
      )}
      <View style={styles.footer}>
        <ErrorText>{error}</ErrorText>
        <Button
          title={picked.size ? t("groupNew.createWith", { count: picked.size }) : t("groupNew.createAndInvite")}
          onPress={create}
          loading={saving}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingTop: HEADER_SPACE - 10 },
  spinner: { marginTop: 30 },
  header: { gap: 8, paddingTop: 10 },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700", marginTop: 8 },
  topic: { color: colors.textMuted, fontSize: 14 },
  topicTitle: { color: colors.text, fontWeight: "800" },
  existing: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 6 },
  existingRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  existingName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 12 },
  footer: { padding: 20, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
