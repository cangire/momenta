import Ionicons from "@expo/vector-icons/Ionicons";
import type { UserSummary } from "@momenta/shared";
import { Link, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, ErrorText, TextField } from "@/components/form";
import { FriendPicker } from "@/components/friend-picker";
import { PersonAvatar } from "@/components/people-row";
import { colors } from "@/constants/colors";
import {
  addMembers,
  getMembers,
  getMyGroups,
  removeMember,
  renameGroup,
  type GroupMember,
  type GroupSummary,
} from "@/lib/groups";
import { listMutuals } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

async function fetchInfo(id: string) {
  const [groups, members] = await Promise.all([getMyGroups(), getMembers(id)]);
  return { group: groups.find((x) => x.id === id) ?? null, members };
}

/** Grup bilgisi: ad (sahibi değiştirir), üyeler, kişi ekle, üye çıkar, gruptan ayrıl. */
export default function GroupInfoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const myId = session?.user.id;
  const [group, setGroup] = useState<GroupSummary | null>(null);
  const [members, setMembers] = useState<GroupMember[] | null>(null);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [friends, setFriends] = useState<UserSummary[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback((data: { group: GroupSummary | null; members: GroupMember[] }) => {
    setGroup(data.group);
    setName(data.group?.name ?? "");
    setMembers(data.members);
  }, []);

  /** Değişiklikten sonra tazele. */
  const load = useCallback(() => fetchInfo(id).then(apply), [id, apply]);

  useEffect(() => {
    let cancelled = false;
    fetchInfo(id)
      .then((d) => !cancelled && apply(d))
      .catch(() => !cancelled && setError("Grup bilgisi yüklenemedi."));
    return () => {
      cancelled = true;
    };
  }, [id, apply]);

  const owner = group?.role === "owner";

  async function rename() {
    if (!name.trim() || name.trim() === group?.name) return;
    setBusy(true);
    try {
      await renameGroup(id, name);
      await load();
    } catch {
      setError("Ad değiştirilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function openAdd() {
    if (!myId) return;
    setAdding(true);
    setPicked(new Set());
    setFriends(await listMutuals(myId).catch(() => []));
  }

  async function add() {
    setBusy(true);
    try {
      await addMembers(id, [...picked]);
      setAdding(false);
      await load();
    } catch (e) {
      setError(
        e instanceof Error && e.message.includes("50") ? "Bir grupta en fazla 50 kişi olabilir." : "Eklenemedi.",
      );
    } finally {
      setBusy(false);
    }
  }

  function confirm(title: string, message: string, action: () => Promise<void>) {
    Alert.alert(title, message, [
      { text: "Vazgeç", style: "cancel" },
      { text: title, style: "destructive", onPress: () => void action() },
    ]);
  }

  const leave = () =>
    confirm(
      "Gruptan ayrıl",
      "Mesajları artık göremezsin. Tekrar eklenmen için bir üyenin seni davet etmesi gerekir.",
      async () => {
        if (!myId) return;
        await removeMember(id, myId);
        router.dismissTo("/inbox");
      },
    );

  const kick = (m: GroupMember) =>
    confirm("Çıkar", `${m.displayName ?? m.username} gruptan çıkarılsın mı?`, async () => {
      await removeMember(id, m.id);
      await load();
    });

  if (!members) {
    return (
      <View style={styles.center}>
        {error ? <Text style={styles.muted}>{error}</Text> : <ActivityIndicator color={colors.accent} />}
      </View>
    );
  }

  const memberIds = new Set(members.map((m) => m.id));

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.label}>Grup adı</Text>
        {owner ? (
          <View style={styles.renameRow}>
            <View style={styles.flex}>
              <TextField value={name} onChangeText={setName} maxLength={80} onEndEditing={rename} />
            </View>
            {name.trim() !== group?.name ? (
              <Pressable onPress={rename} style={styles.save} disabled={busy}>
                <Text style={styles.saveText}>Kaydet</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Text style={styles.name}>{group?.name}</Text>
        )}

        <View style={styles.sectionHead}>
          <Text style={styles.section}>Üyeler {members.length}</Text>
          <Pressable onPress={openAdd} style={styles.addButton} hitSlop={6}>
            <Ionicons name="person-add" size={15} color={colors.accent} />
            <Text style={styles.addText}>Kişi ekle</Text>
          </Pressable>
        </View>
        {members.map((m) => {
          const label = m.displayName ?? m.username;
          return (
            <View key={m.id} style={styles.member}>
              <Link href={{ pathname: "/user/[username]", params: { username: m.username } }} asChild>
                <Pressable style={styles.memberInfo}>
                  <PersonAvatar name={label} photoUrl={m.avatarUrl} size={40} />
                  <View style={styles.flex}>
                    <Text style={styles.memberName}>
                      {label}
                      {m.id === myId ? " (sen)" : ""}
                    </Text>
                    <Text style={styles.muted}>{m.role === "owner" ? "Kurucu" : `@${m.username}`}</Text>
                  </View>
                </Pressable>
              </Link>
              {owner && m.id !== myId ? (
                <Pressable onPress={() => kick(m)} hitSlop={8}>
                  <Ionicons name="remove-circle-outline" size={22} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
          );
        })}

        <ErrorText>{error}</ErrorText>
        <Pressable onPress={leave} style={styles.leave}>
          <Ionicons name="exit-outline" size={18} color={colors.danger} />
          <Text style={styles.leaveText}>Gruptan ayrıl</Text>
        </Pressable>
      </ScrollView>

      <Modal
        visible={adding}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAdding(false)}
      >
        <SafeAreaView style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>Gruba kişi ekle</Text>
            <Pressable onPress={() => setAdding(false)} hitSlop={8}>
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>
          {friends === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <FriendPicker
              friends={friends}
              picked={picked}
              disabledIds={memberIds}
              onToggle={(uid) =>
                setPicked((prev) => {
                  const next = new Set(prev);
                  if (next.has(uid)) next.delete(uid);
                  else next.add(uid);
                  return next;
                })
              }
            />
          )}
          <View style={styles.footer}>
            <Button title={picked.size ? `${picked.size} kişiyi ekle` : "Kişi seç"} onPress={add} loading={busy} />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  content: { padding: 20, paddingTop: 100, gap: 10 },
  flex: { flex: 1 },
  label: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  name: { color: colors.text, fontSize: 20, fontWeight: "800" },
  renameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  save: { backgroundColor: colors.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  saveText: { color: colors.text, fontWeight: "800" },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16 },
  section: { color: colors.text, fontSize: 18, fontWeight: "800" },
  addButton: { flexDirection: "row", alignItems: "center", gap: 6 },
  addText: { color: colors.accent, fontSize: 14, fontWeight: "700" },
  member: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  memberInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  memberName: { color: colors.text, fontSize: 15, fontWeight: "700" },
  muted: { color: colors.textMuted, fontSize: 13 },
  leave: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 24 },
  leaveText: { color: colors.danger, fontSize: 15, fontWeight: "700" },
  sheet: { flex: 1, backgroundColor: colors.bg },
  sheetHeader: { flexDirection: "row", alignItems: "center", padding: 20 },
  sheetTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: "800" },
  spinner: { marginTop: 30 },
  footer: { padding: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
