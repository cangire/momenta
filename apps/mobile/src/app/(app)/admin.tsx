import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "@/components/pressable";
import { listPerf } from "@/lib/list-perf";
import { Image } from "expo-image";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GroupCover } from "@/components/group-cover";
import { withAdminGate } from "@/components/admin-gate";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { type ConfirmAction, useConfirmMenu } from "@/components/confirm-menu";
import { timeAgoTr } from "@/lib/reviews";
import { supabase } from "@/lib/supabase";
import { formatDate, t } from "@/lib/i18n";

interface Report {
  id: string;
  created_at: string;
  reason: string;
  target_type:
    | "user"
    | "review"
    | "reply"
    | "meme"
    | "creation"
    | "comment"
    | "post"
    | "poll"
    | "message"
    | "group_message"
    | "group_photo";
  target_id: string;
  reporter: string;
  target_user: string | null;
  target_username: string | null;
  review_body: string | null;
  review_media: string | null;
  report_count: number;
  meme_image: string | null;
  meme_text: string | null;
  ai_status: "pending" | "violation" | "ok" | "unsure" | "error" | null;
  ai_reason: string | null;
}

interface LogEntry {
  id: string;
  created_at: string;
  target_type: string;
  action: "removed" | "spoiler" | "unlinked" | "warned" | "muted" | "frozen" | "closed" | "reopened";
  reason: string | null;
  snapshot: Record<string, unknown>;
  username: string | null;
}

interface ClosedAccount {
  user_id: string;
  username: string;
  display_name: string | null;
  /** null: kalıcı kapatma. */
  until: string | null;
  created_at: string;
}

/** Kapatılan hesap bu kadar gün itiraz için durur, sonra silinir (expired_closures). */
const APPEAL_DAYS = 30;

function closedLabel(a: ClosedAccount): string {
  const day = (d: Date) => formatDate(d, { day: "numeric", month: "long" });
  return a.until
    ? t("admin.frozenUntil", { date: day(new Date(a.until)) })
    : t("admin.closedUntil", { date: day(new Date(Date.parse(a.created_at) + APPEAL_DAYS * 86400_000)) });
}

const aiLabels = (): Record<string, { text: string; color: string; icon: keyof typeof Ionicons.glyphMap }> => ({
  pending: { text: t("admin.aiPending"), color: colors.textMuted, icon: "hourglass-outline" },
  ok: { text: t("admin.aiOk"), color: colors.ok, icon: "checkmark-circle" },
  unsure: { text: t("admin.aiUnsure"), color: colors.star, icon: "help-circle" },
  violation: { text: t("admin.aiViolation"), color: colors.danger, icon: "alert-circle" },
  error: { text: t("admin.aiError"), color: colors.textMuted, icon: "warning-outline" },
});

/** Kaldırılan içeriğin özeti (kayıttaki kopyadan). */
function snapshotText(e: LogEntry): string {
  const s = e.snapshot;
  const parts = [s.title, s.body, s.description, s.top_text, s.bottom_text].filter((x) => typeof x === "string");
  return (parts as string[]).join(" · ").slice(0, 300) || t("admin.image");
}

const typeLabels = (): Record<string, string> => ({
  review: t("admin.typeReview"),
  meme: t("admin.typeMeme"),
  creation: t("admin.typeCreation"),
  comment: t("admin.typeComment"),
  post: t("admin.typePost"),
  poll: t("admin.typePoll"),
  message: t("admin.typeMessage"),
  group_message: t("admin.typeGroupMessage"),
  group_photo: t("groupPhoto.title"),
  user: t("admin.typeUser"),
});
const deleteLabels = (): Record<string, string> => ({
  review: t("admin.deleteReview"),
  meme: t("admin.deletePost"),
  creation: t("admin.deletePost"),
  comment: t("admin.deleteReview"),
  post: t("admin.deletePost"),
  poll: t("admin.deletePoll"),
  group_message: t("admin.deleteMessage"),
  group_photo: t("groupPhoto.remove"),
});

const logIcons = {
  removed: "trash",
  unlinked: "unlink",
  spoiler: "eye-off",
  warned: "warning",
  muted: "volume-mute",
  frozen: "snow",
  closed: "lock-closed",
  reopened: "lock-open",
} as const;
const logLabels = (): Record<LogEntry["action"], string> => ({
  removed: t("admin.removed"),
  unlinked: t("admin.unlinked"),
  spoiler: t("admin.spoilerMarked"),
  warned: t("admin.warned"),
  muted: t("admin.muted"),
  frozen: t("admin.frozen"),
  closed: t("admin.closed"),
  reopened: t("admin.reopened"),
});

/** Moderasyon (yalnızca yöneticiler): açık şikâyetler; yorumu sil, şikâyeti kapat, profile git. */
function AdminScreen() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<"queue" | "log" | "closed">("queue");
  const [log, setLog] = useState<LogEntry[] | null>(null);
  const [closed, setClosed] = useState<ClosedAccount[]>([]);
  const { open: openMenu, menu } = useConfirmMenu();

  const load = useCallback(() => {
    supabase.rpc("admin_reports").then(({ data, error: e }) => {
      if (e) setError(e.message);
      setReports((data as Report[]) ?? []);
    });
    supabase.rpc("admin_moderation_log").then(({ data }) => setLog((data as LogEntry[]) ?? []));
    supabase.rpc("admin_closed_accounts").then(({ data }) => setClosed((data as ClosedAccount[]) ?? []));
  }, []);

  useFocusEffect(load);

  /** Aynı hedefe ait tüm açık şikâyetleri kapat. */
  async function resolve(r: Report) {
    setBusy(r.id);
    await supabase
      .from("reports")
      .update({ resolved_at: new Date().toISOString() })
      .eq("target_id", r.target_id)
      .is("resolved_at", null);
    setBusy(null);
    load();
  }

  /** İçeriği kaldır: kayda geçer, aynı hedefin şikâyetleri kapanır, sahibine nedeniyle bildirim gider. */
  async function deleteTarget(r: Report) {
    setBusy(r.id);
    const { error: e } = await supabase.rpc("admin_remove_reported", { p_report: r.id });
    if (e) setError(e.message);
    setBusy(null);
    load();
  }

  /** Kişiye yaptırım: uyarı bildirimi ya da 7 gün mesaj kısıtlaması. Bildirimde kimin şikâyet ettiği yazmaz. */
  async function sanction(r: Report, action: "warn" | "mute") {
    setBusy(r.id);
    const { error: e } = await supabase.rpc("admin_sanction", { p_report: r.id, p_action: action });
    setError(e ? e.message : null);
    setBusy(null);
    load();
  }

  /** Hesabı dondur ya da kapat: her biri ne olacağını anlatıp onay ister. */
  function askAccount(r: Report) {
    const action = (p_action: "freeze7" | "freeze30" | "close"): ConfirmAction => ({
      label: t(`admin.${p_action}`),
      icon: p_action === "close" ? "lock-closed-outline" : "snow-outline",
      warning: t(p_action === "close" ? "admin.closeWarning" : "admin.freezeWarning"),
      confirm: t("admin.confirm"),
      failed: t("admin.failed"),
      run: async () => {
        const { error: e } = await supabase.rpc("admin_sanction", { p_report: r.id, p_action });
        if (e) throw e;
        load();
      },
    });
    openMenu(`@${r.target_username}`, action("freeze7"), action("freeze30"), action("close"));
  }

  async function reopen(a: ClosedAccount) {
    setBusy(a.user_id);
    const { error: e } = await supabase.rpc("admin_reopen_account", { p_user: a.user_id });
    setError(e ? e.message : null);
    setBusy(null);
    load();
  }

  const tabs = (
    <View style={styles.tabs}>
      {(
        [
          ["queue", `${t("admin.queue")}${reports?.length ? ` (${reports.length})` : ""}`],
          ["log", t("admin.autoRemoved")],
          ["closed", `${t("admin.closedTab")}${closed.length ? ` (${closed.length})` : ""}`],
        ] as const
      ).map(([key, label]) => (
        <Pressable key={key} onPress={() => setView(key)} style={[styles.tab, view === key && styles.tabOn]}>
          <Text style={styles.tabText}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );

  if (view === "closed") {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <FlatList
          {...listPerf}
          data={closed}
          keyExtractor={(a) => a.user_id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View>
              {tabs}
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </View>
          }
          ListEmptyComponent={<Text style={styles.empty}>{t("admin.closedEmpty")}</Text>}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item: a }) => (
            <View style={styles.row}>
              <Text style={styles.kind}>
                {a.display_name ? `${a.display_name} · @${a.username}` : `@${a.username}`}
              </Text>
              <Text style={styles.meta}>{closedLabel(a)}</Text>
              <View style={styles.actions}>
                <Pressable onPress={() => reopen(a)} disabled={busy === a.user_id} style={styles.action}>
                  <Text style={styles.actionText}>{t("admin.reopen")}</Text>
                </Pressable>
              </View>
            </View>
          )}
        />
      </SafeAreaView>
    );
  }

  if (view === "log") {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <FlatList
          {...listPerf}
          data={log ?? []}
          keyExtractor={(e) => e.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View>
              {tabs}
              <Text style={styles.meta}>{t("admin.logIntro")}</Text>
            </View>
          }
          ListEmptyComponent={<Text style={styles.empty}>{t("admin.logEmpty")}</Text>}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item: e }) => (
            <View style={styles.row}>
              <View style={styles.head}>
                <Ionicons
                  name={logIcons[e.action]}
                  size={16}
                  color={
                    e.action === "removed" ? colors.danger : e.action === "unlinked" ? colors.textMuted : colors.star
                  }
                />
                <Text style={styles.kind}>
                  {typeLabels()[e.target_type] ?? e.target_type} · {logLabels()[e.action]}
                </Text>
                <Text style={styles.time}>{timeAgoTr(e.created_at)}</Text>
              </View>
              {e.username ? <Text style={styles.meta}>@{e.username}</Text> : null}
              {["warned", "muted", "frozen", "closed", "reopened"].includes(e.action) ? null : (
                <Text style={styles.body}>{snapshotText(e)}</Text>
              )}
              {e.reason ? <Text style={styles.aiReason}>{t("admin.reasonLabel", { reason: e.reason })}</Text> : null}
            </View>
          )}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <FlatList
        {...listPerf}
        data={reports ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View>
            {tabs}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          reports === null ? (
            <ActivityIndicator color={colors.accent} style={styles.spinner} />
          ) : (
            <Text style={styles.empty}>{t("admin.noReports")}</Text>
          )
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item: r }) => (
          <View style={styles.row}>
            <View style={styles.head}>
              <Ionicons
                name={r.target_type === "review" ? "chatbox-ellipses" : r.target_type === "meme" ? "image" : "person"}
                size={16}
                color={colors.danger}
              />
              <Text style={styles.kind}>
                {typeLabels()[r.target_type] ?? t("admin.typeUser")}
                {r.report_count > 1 ? ` · ${t("admin.reportCount", { count: r.report_count })}` : ""}
              </Text>
              <Text style={styles.time}>{timeAgoTr(r.created_at)}</Text>
            </View>
            <Text style={styles.reason}>“{r.reason}”</Text>
            {r.ai_status && aiLabels()[r.ai_status] ? (
              <View style={styles.ai}>
                <Ionicons name={aiLabels()[r.ai_status].icon} size={14} color={aiLabels()[r.ai_status].color} />
                <Text style={[styles.aiText, { color: aiLabels()[r.ai_status].color }]}>
                  {aiLabels()[r.ai_status].text}
                </Text>
              </View>
            ) : null}
            {r.ai_reason ? <Text style={styles.aiReason}>{r.ai_reason}</Text> : null}
            <Text style={styles.meta}>
              {t("admin.reporterTarget", { reporter: r.reporter, target: r.target_user ?? t("admin.deleted") })}
            </Text>
            {r.meme_image ? (
              <View>
                {r.target_type === "group_photo" ? (
                  <GroupCover group={{ photo: { path: r.meme_image, mine: false }, media: null }} width={140} />
                ) : (
                  <Image source={r.meme_image} style={styles.memeImage} contentFit="cover" />
                )}
                {r.meme_text ? <Text style={styles.body}>{r.meme_text}</Text> : null}
              </View>
            ) : null}
            {r.review_body ? (
              <Text style={styles.body} numberOfLines={6}>
                {r.review_body}
              </Text>
            ) : null}
            <View style={styles.actions}>
              {r.target_username ? (
                <Link href={{ pathname: "/user/[username]", params: { username: r.target_username } }} asChild>
                  <Pressable style={styles.action}>
                    <Text style={styles.actionText}>{t("admin.openProfile")}</Text>
                  </Pressable>
                </Link>
              ) : null}
              {r.target_type !== "user" &&
              r.target_type !== "reply" &&
              r.target_type !== "message" &&
              (r.review_body || r.meme_image) ? (
                <Pressable
                  onPress={() => deleteTarget(r)}
                  disabled={busy === r.id}
                  style={[styles.action, styles.danger]}
                >
                  <Text style={styles.actionText}>{deleteLabels()[r.target_type] ?? t("common.delete")}</Text>
                </Pressable>
              ) : null}
              {r.target_username ? (
                <>
                  <Pressable onPress={() => sanction(r, "warn")} disabled={busy === r.id} style={styles.action}>
                    <Text style={styles.actionText}>{t("admin.warn")}</Text>
                  </Pressable>
                  <Pressable onPress={() => sanction(r, "mute")} disabled={busy === r.id} style={styles.action}>
                    <Text style={styles.actionText}>{t("admin.mute")}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => askAccount(r)}
                    disabled={busy === r.id}
                    style={[styles.action, styles.danger]}
                  >
                    <Text style={styles.actionText}>{t("admin.account")}</Text>
                  </Pressable>
                </>
              ) : null}
              <Pressable onPress={() => resolve(r)} disabled={busy === r.id} style={styles.action}>
                <Text style={styles.actionText}>{busy === r.id ? "…" : t("admin.dismiss")}</Text>
              </Pressable>
            </View>
          </View>
        )}
      />
      {menu}
    </SafeAreaView>
  );
}

export default withAdminGate(AdminScreen);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  list: { padding: 20, paddingTop: HEADER_SPACE, paddingBottom: 40 },
  spinner: { marginTop: 30 },
  empty: { color: colors.textMuted, fontSize: 15, textAlign: "center", marginTop: 30 },
  error: { color: colors.danger, fontSize: 13, marginBottom: 10 },
  separator: { height: 1, backgroundColor: colors.border },
  row: { paddingVertical: 14, gap: 6 },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  kind: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "800" },
  time: { color: colors.textMuted, fontSize: 12 },
  reason: { color: colors.textSoft, fontSize: 14, fontStyle: "italic" },
  meta: { color: colors.textMuted, fontSize: 12 },
  body: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 19,
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: 10,
  },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  tabs: {
    flexDirection: "row",
    padding: 3,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: 12,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 8,
  },
  tabOn: { backgroundColor: colors.accentFill },
  tabText: { color: colors.text, fontSize: 13, fontWeight: "700", textAlign: "center" },
  ai: { flexDirection: "row", alignItems: "center", gap: 5 },
  aiText: { fontSize: 12, fontWeight: "800" },
  aiReason: { color: colors.textSoft, fontSize: 12, lineHeight: 17 },
  memeImage: { width: "100%", aspectRatio: 16 / 9, borderRadius: 8, backgroundColor: colors.surface, marginBottom: 6 },
  action: { backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  danger: { backgroundColor: colors.dangerFill },
  actionText: { color: colors.text, fontSize: 13, fontWeight: "700" },
});
