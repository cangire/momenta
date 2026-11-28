import { libraryStatusLabel, type MediaType } from "@momenta/shared";
import { Image } from "expo-image";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccountSwitcher } from "@/components/account-switcher";
import { PersonAvatar } from "@/components/people-row";
import { ListsShelf } from "@/components/lists-shelf";
import { SupporterBadge } from "@/components/supporter-badge";
import { UserCreations } from "@/components/user-creations";
import { colors } from "@/constants/colors";
import {
  deleteAccount,
  getLibraryStats,
  getRecentActivity,
  type ActivityItem,
  type LibraryStatRow,
} from "@/lib/profile";
import { getFollowCounts } from "@/lib/social";
import { timeAgoTr } from "@/lib/reviews";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

/** Her tür için "bitirdim" ve "devam ediyorum" sayaçlarının etiketi. */
const STAT_CARDS: { type: MediaType; done: string; doing: string }[] = [
  { type: "movie", done: "film izledim", doing: "izleniyor" },
  { type: "tv", done: "dizi izledim", doing: "izleniyor" },
  { type: "anime", done: "anime izledim", doing: "izleniyor" },
  { type: "game", done: "oyun oynadım", doing: "oynanıyor" },
  { type: "book", done: "kitap okudum", doing: "okunuyor" },
  { type: "article", done: "makale okudum", doing: "okunuyor" },
  { type: "music", done: "albüm/şarkı dinledim", doing: "dinleniyor" },
  { type: "podcast", done: "podcast dinledim", doing: "dinleniyor" },
];

export default function ProfileScreen() {
  const { session, profile, signOut } = useAuth();
  const userId = session?.user.id;
  const [stats, setStats] = useState<LibraryStatRow[] | null>(null);
  const [switching, setSwitching] = useState(false);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [counts, setCounts] = useState<{ followers: number; following: number } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let cancelled = false;
      Promise.all([
        getLibraryStats(userId),
        getRecentActivity(userId),
        getFollowCounts(userId),
        supabase.rpc("is_admin").then((r) => r.data === true),
      ])
        .then(([s, a, c, admin]) => {
          if (cancelled) return;
          setStats(s);
          setActivity(a);
          setCounts(c);
          setIsAdmin(admin);
        })
        .catch(() => !cancelled && setStats([]));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  const count = (type: MediaType, pred: (r: LibraryStatRow) => boolean) =>
    (stats ?? []).filter((r) => r.type === type && pred(r)).reduce((n, r) => n + r.items, 0);
  const totalItems = (stats ?? []).reduce((n, r) => n + r.items, 0);
  const playHours = Math.round((stats ?? []).reduce((n, r) => n + r.playtime_minutes, 0) / 60);
  const owned = (stats ?? []).filter((r) => r.owned).reduce((n, r) => n + r.items, 0);

  function confirmDelete() {
    Alert.alert(
      "Hesabını sil",
      "Kütüphanen, puanların, yorumların ve bağlı hesapların kalıcı olarak silinecek. Bu işlem geri alınamaz.",
      [
        { text: "Vazgeç", style: "cancel" },
        {
          text: "Devam",
          style: "destructive",
          onPress: () =>
            Alert.alert("Emin misin?", "Hesabın ve tüm verilerin şimdi silinecek.", [
              { text: "Vazgeç", style: "cancel" },
              {
                text: "Hesabımı sil",
                style: "destructive",
                onPress: async () => {
                  setDeleting(true);
                  try {
                    await deleteAccount();
                    await signOut();
                  } catch {
                    setDeleting(false);
                    Alert.alert("Silinemedi", "Bir sorun oluştu, tekrar dene.");
                  }
                },
              },
            ]),
        },
      ],
    );
  }

  if (!profile) return null;
  const name = profile.display_name ?? profile.username;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.identity}>
          <PersonAvatar name={name} photoUrl={profile.avatar_url} size={84} />
          <View style={styles.flex}>
            <Text style={styles.name}>{name}</Text>
            {profile.is_supporter ? <SupporterBadge /> : null}
            <Text style={styles.username}>@{profile.username}</Text>
            {counts ? (
              <Text style={styles.username}>
                <Text style={styles.countValue}>{counts.followers}</Text> takipçi ·{" "}
                <Text style={styles.countValue}>{counts.following}</Text> takip
              </Text>
            ) : null}
            <Link href="/profile-edit" asChild>
              <Pressable style={styles.editButton} hitSlop={6}>
                <Text style={styles.editText}>Profili düzenle</Text>
              </Pressable>
            </Link>
          </View>
        </View>

        {stats === null ? (
          <ActivityIndicator color={colors.accent} style={styles.spinner} />
        ) : (
          <>
            <View style={styles.summary}>
              <Summary value={totalItems} label="kayıt" />
              <Summary value={owned} label="sahip olunan" />
              <Summary value={playHours} label="saat oyun" />
            </View>

            <View style={styles.grid}>
              {STAT_CARDS.map((c) => {
                const done = count(c.type, (r) => r.status === "completed");
                const doing = count(c.type, (r) => r.status === "in_progress");
                if (done === 0 && doing === 0) return null;
                return (
                  <View key={c.type} style={styles.statCard}>
                    <Text style={styles.statValue}>{done}</Text>
                    <Text style={styles.statLabel}>{c.done}</Text>
                    {doing > 0 ? (
                      <Text style={styles.statSub}>
                        {doing} {c.doing}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {userId ? <ListsShelf userId={userId} own title="Listelerim" /> : null}

        {activity.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Son hareketler</Text>
            {activity.map((a, i) => (
              <Link
                key={`${a.kind}-${a.media.id}-${i}`}
                href={{ pathname: "/media/[id]", params: { id: a.media.id } }}
                asChild
              >
                <Pressable style={({ pressed }) => pressed && { opacity: 0.6 }}>
                  <View style={styles.activity}>
                    {a.media.posterUrl ? (
                      <Image source={a.media.posterUrl} style={styles.thumb} contentFit="cover" />
                    ) : (
                      <View style={styles.thumb} />
                    )}
                    <View style={styles.flex}>
                      <Text style={styles.activityTitle} numberOfLines={1}>
                        {a.media.title}
                      </Text>
                      <Text style={styles.activityMeta} numberOfLines={2}>
                        {a.kind === "review"
                          ? `Yorum: “${a.body}”`
                          : `${libraryStatusLabel(a.media.type, a.status!)}${a.rating ? ` · ★ ${a.rating}/10` : ""}`}
                      </Text>
                    </View>
                    <Text style={styles.time}>{timeAgoTr(a.at)}</Text>
                  </View>
                </Pressable>
              </Link>
            ))}
          </>
        ) : null}

        {session ? <UserCreations userId={session.user.id} title="Yaptıklarım" /> : null}

        <Text style={styles.sectionTitle}>Hesap</Text>
        <View style={styles.settings}>
          <SettingsRow label="Öneriler ve sohbetler" onPress={() => router.push("/inbox")} />
          <SettingsRow label="İstatistiklerim ve yıl özeti" onPress={() => router.push("/stats")} />
          <SettingsRow label="Üyelik (üretici · destekçi)" onPress={() => router.push("/membership")} />
          <SettingsRow label="Zevkimi güncelle (öneriler için)" onPress={() => router.push("/taste")} />
          <SettingsRow label="Nasıl kullanılır? (rehber)" onPress={() => router.push("/guide")} />
          {isAdmin ? <SettingsRow label="Moderasyon (şikâyetler)" onPress={() => router.push("/admin")} /> : null}
          {isAdmin ? (
            <SettingsRow label="Reklamlar (sponsorlu kartlar)" onPress={() => router.push("/admin-ads")} />
          ) : null}
          <SettingsRow label="Steam bağlantısı" onPress={() => router.navigate("/library")} />
          <SettingsRow label="Hesap değiştir / ekle" onPress={() => setSwitching(true)} />
          <SettingsRow label="Çıkış yap" onPress={signOut} />
          <SettingsRow
            label={deleting ? "Siliniyor…" : "Hesabımı sil"}
            danger
            onPress={deleting ? undefined : confirmDelete}
          />
        </View>
      </ScrollView>
      <Modal visible={switching} transparent animationType="slide" onRequestClose={() => setSwitching(false)}>
        <Pressable style={styles.switchBackdrop} onPress={() => setSwitching(false)}>
          <Pressable style={styles.switchSheet} onPress={() => {}}>
            <Text style={styles.switchTitle}>Hesaplar</Text>
            <AccountSwitcher currentUserId={session?.user.id} onDone={() => setSwitching(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Summary({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.summaryItem}>
      <Text style={styles.summaryValue}>{value.toLocaleString("tr-TR")}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function SettingsRow({ label, onPress, danger }: { label: string; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.settingsRow, pressed && { opacity: 0.6 }]}>
      <Text style={[styles.settingsText, danger && styles.danger]}>{label}</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  switchBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  switchSheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  switchTitle: { color: colors.text, fontSize: 18, fontWeight: "800" },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48 },
  flex: { flex: 1 },
  spinner: { marginTop: 24 },
  identity: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
  name: { color: colors.text, fontSize: 24, fontWeight: "800" },
  username: { color: colors.textMuted, fontSize: 14, marginTop: 2 },
  countValue: { color: colors.text, fontWeight: "800" },
  editButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editText: { color: colors.textSoft, fontSize: 13, fontWeight: "700" },
  summary: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: 12,
    paddingVertical: 14,
    marginTop: 20,
  },
  summaryItem: { flex: 1, alignItems: "center" },
  summaryValue: { color: colors.text, fontSize: 20, fontWeight: "800" },
  summaryLabel: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  statCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 14, width: "48%", flexGrow: 1 },
  statValue: { color: colors.text, fontSize: 26, fontWeight: "800" },
  statLabel: { color: colors.textSoft, fontSize: 13, fontWeight: "600" },
  statSub: { color: colors.accent, fontSize: 12, fontWeight: "700", marginTop: 4 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "800", marginTop: 28, marginBottom: 8 },
  activity: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  thumb: { width: 36, height: 54, borderRadius: 4, backgroundColor: colors.surface },
  activityTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  activityMeta: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  time: { color: colors.textMuted, fontSize: 12 },
  settings: { backgroundColor: colors.surface, borderRadius: 12 },
  settingsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  settingsText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  danger: { color: colors.danger },
  chevron: { color: colors.textMuted, fontSize: 20 },
});
