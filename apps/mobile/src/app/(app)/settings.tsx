import Ionicons from "@expo/vector-icons/Ionicons";
import Constants from "expo-constants";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AccountSwitcher } from "@/components/account-switcher";
import { Pressable } from "@/components/pressable";
import { colors } from "@/constants/colors";
import { HEADER_SPACE } from "@/constants/layout";
import { fonts } from "@/constants/fonts";
import { WEB_SITE_LABEL, WEB_SITE_URL } from "@/constants/site";
import { getThemePref, setThemePref, type ThemePref } from "@/lib/theme";
import { getLangPref, setLangPref, t, type LangPref, type TKey } from "@/lib/i18n";
import { getTitleMode, setTitleMode, TITLE_MODES, type TitleMode } from "@/lib/title-mode";
import { shareInvite } from "@/lib/invite";
import { exportMyData, pickBackup, restoreBackup } from "@/lib/data-export";
import { legalDoc } from "@/lib/legal";
import { clearCutouts } from "@/lib/cutout";
import { deleteAccount, ReauthRequiredError } from "@/lib/profile";
import { usePaymentsOpen } from "@/lib/payments";
import { logError, showError } from "@/lib/report-error";
import { getHideReadReceipts, setHideReadReceipts } from "@/lib/social";
import { setMomoHidden, setMomoQuiet, useMomoHidden, useMomoQuiet } from "@/lib/momo";
import { getHideTitleMemes, setHideTitleMemes } from "@/lib/title-memes-pref";
import { getAdminAccess } from "@/lib/admin-access";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

type Row = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  href?: Href;
  onPress?: () => void;
  danger?: boolean;
};

const LANG_PREFS: LangPref[] = ["system", "tr", "en"];

const THEME_TEXT: Record<ThemePref, TKey> = {
  system: "settings.themeSystem",
  night: "settings.themeNight",
  day: "settings.themeDay",
};
const THEME_PREFS = Object.keys(THEME_TEXT) as ThemePref[];

const TITLE_MODE_TEXT: Record<TitleMode, { label: TKey; hint: TKey }> = {
  auto: { label: "settings.titleModeAuto", hint: "settings.titleModeAutoHint" },
  original: { label: "settings.titleModeOriginal", hint: "settings.titleModeOriginalHint" },
  local: { label: "settings.titleModeLocal", hint: "settings.titleModeLocalHint" },
};

/** Dil adları her zaman kendi dilinde yazılır; "Sistem" seçili dilde. */
function langLabel(p: LangPref): string {
  if (p === "tr") return "Türkçe";
  if (p === "en") return "English";
  return t("settings.languageSystem");
}

/**
 * Ayarlar: hesap, bağlantılar, destek ve (yöneticiyse) yönetim. Profil sayfası içeriğe ayrıldı; buraya profilin
 * sağ üstündeki dişliden gelinir.
 */
export default function SettingsScreen() {
  const { session, profile, signOut } = useAuth();
  const userId = session?.user.id;
  const [switching, setSwitching] = useState(false);
  const momoHidden = useMomoHidden();
  const momoQuiet = useMomoQuiet();
  const [deleting, setDeleting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function restoreData() {
    let b;
    try {
      b = await pickBackup();
    } catch {
      Alert.alert(t("restore.badFile"));
      return;
    }
    if (!b) return;
    try {
      const r = await restoreBackup(b);
      Alert.alert(t("restore.doneTitle"), t("restore.doneBody", r));
    } catch {
      Alert.alert(t("restore.failed"), t("settings.tryAgainBody"));
    }
  }

  async function downloadData() {
    setExporting(true);
    try {
      await exportMyData();
    } catch {
      Alert.alert(t("settings.exportFailed"), t("settings.tryAgainBody"));
    } finally {
      setExporting(false);
    }
  }
  const [pickingTheme, setPickingTheme] = useState(false);
  const [pickingLang, setPickingLang] = useState(false);
  const [pickingTitles, setPickingTitles] = useState(false);
  const [hideReceipts, setHideReceipts] = useState<boolean | null>(null);
  const [hideMemes, setHideMemes] = useState<boolean | null>(null);
  // Satış kapalıyken üyelik satırları (ve yalnızca üyelere açık ayar) gösterilmez.
  const selling = usePaymentsOpen() !== false;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getAdminAccess().then((a) => !cancelled && a && setIsAdmin(a !== "none"));
      getHideTitleMemes().then((h) => !cancelled && setHideMemes(h));
      if (userId) getHideReadReceipts().then((h) => !cancelled && setHideReceipts(h));
      return () => {
        cancelled = true;
      };
    }, [userId]),
  );

  function toggleReceipts() {
    const next = !hideReceipts;
    Alert.alert(
      next ? t("settings.receiptsOffTitle") : t("settings.receiptsOnTitle"),
      next ? t("settings.receiptsOffBody") : t("settings.receiptsOnBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: next ? t("settings.turnOff") : t("settings.turnOn"),
          onPress: async () => {
            setHideReceipts(next);
            await setHideReadReceipts(next).catch(() => setHideReceipts(!next));
          },
        },
      ],
    );
  }

  function confirmSignOut() {
    Alert.alert(t("settings.signOut"), t("settings.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("settings.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  }

  function confirmSignOutAll() {
    Alert.alert(t("settings.signOutAll"), t("settings.signOutAllBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("settings.signOutAll"),
        style: "destructive",
        onPress: () =>
          void signOut(true).catch((e) => showError(e, "settings.signOutAll", t("settings.signOutAllFailed"))),
      },
    ]);
  }

  function confirmReset() {
    Alert.alert(t("settings.resetAccount"), t("settings.resetBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: () =>
          Alert.alert(t("settings.areYouSure"), t("settings.resetConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("settings.reset"),
              style: "destructive",
              onPress: async () => {
                setResetting(true);
                const { error } = await supabase.rpc("reset_my_account");
                setResetting(false);
                if (error) Alert.alert(t("settings.resetFailed"), t("settings.tryAgainBody"));
                else
                  Alert.alert(t("settings.resetDone"), t("settings.resetDoneBody"), [
                    { text: t("settings.later"), style: "cancel" },
                    {
                      text: t("settings.pickTaste"),
                      onPress: () => router.push("/genres"),
                    },
                  ]);
              },
            },
          ]),
      },
    ]);
  }

  function confirmDelete() {
    Alert.alert(t("settings.deleteTitle"), t("settings.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: () =>
          Alert.alert(t("settings.areYouSure"), t("settings.deleteConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            {
              text: t("settings.deleteMine"),
              style: "destructive",
              onPress: async () => {
                setDeleting(true);
                try {
                  await deleteAccount();
                  if (session) await clearCutouts(session.user.id).catch(() => {});
                  await signOut();
                } catch (e) {
                  setDeleting(false);
                  if (e instanceof ReauthRequiredError) {
                    // Çalınan oturumla silinmesin: yakın zamanda giriş yapılmış olmalı.
                    Alert.alert(t("settings.reauthTitle"), t("settings.reauthBody"), [
                      { text: t("common.cancel"), style: "cancel" },
                      { text: t("settings.signOut"), style: "destructive", onPress: () => void signOut() },
                    ]);
                    return;
                  }
                  logError(e, "settings.deleteAccount");
                  Alert.alert(t("settings.deleteFailed"), t("settings.tryAgainBody"));
                }
              },
            },
          ]),
      },
    ]);
  }

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: t("settings.groupAccount"),
      rows: [
        {
          icon: "person-outline",
          label: t("settings.editProfile"),
          href: "/profile-edit",
        },
        {
          icon: "key-outline",
          label: t("settings.changePassword"),
          href: "/new-password",
        },
        ...(profile
          ? [
              {
                icon: "gift-outline",
                label: t("invite.action"),
                hint: t("invite.hint"),
                onPress: () => shareInvite(profile.username),
              } as Row,
            ]
          : []),
        {
          icon: "eye-outline",
          label: t("settings.receipts"),
          hint: hideReceipts === null ? undefined : hideReceipts ? t("settings.off") : t("settings.on"),
          onPress: hideReceipts === null ? undefined : toggleReceipts,
        },
        ...(selling || profile?.is_supporter
          ? [
              {
                icon: "images-outline",
                label: t("settings.hideTitleMemes"),
                hint: !profile?.is_supporter
                  ? t("settings.supporterOnly")
                  : hideMemes
                    ? t("settings.hideTitleMemesOn")
                    : t("settings.hideTitleMemesOff"),
                onPress: !profile?.is_supporter
                  ? () => router.push("/membership")
                  : hideMemes === null
                    ? undefined
                    : () => {
                        setHideMemes(!hideMemes);
                        setHideTitleMemes(!hideMemes);
                      },
              } as Row,
            ]
          : []),
        ...(selling || profile?.is_supporter
          ? [
              {
                icon: "snow-outline",
                label: t("supporterTheme.title"),
                hint: profile?.is_supporter ? t("supporterTheme.settingsHint") : t("settings.supporterOnly"),
                href: "/supporter-theme",
              } as Row,
            ]
          : []),
        {
          icon: "lock-closed-outline",
          label: t("privacy.title"),
          hint: t("privacy.settingsHint2"),
          href: "/privacy-settings",
        },
        {
          icon: "volume-mute-outline",
          label: t("muted.title"),
          hint: t("muted.settingsHint"),
          href: "/muted",
        },
        {
          icon: "ban-outline",
          label: t("blocked.title"),
          hint: t("blocked.settingsHint"),
          href: "/blocked",
        },
        {
          icon: "hand-left-outline",
          label: t("settings.removedPosts"),
          hint: t("settings.appealHint"),
          href: "/appeals",
        },
        {
          icon: "apps-outline",
          label: t("contentTypes.title"),
          hint: t("contentTypes.hint"),
          href: "/content-types",
        },
        {
          icon: "eye-off-outline",
          label: t("notSuggested.title"),
          hint: t("notSuggested.hint"),
          href: "/not-suggested",
        },
        {
          icon: "notifications-outline",
          label: t("settings.notifications"),
          hint: t("settings.notificationsHint"),
          href: "/notification-settings",
        },
        ...(selling
          ? [
              {
                icon: "star-outline",
                label: t("settings.membership"),
                hint: t("settings.membershipHint"),
                href: "/membership",
              } as Row,
            ]
          : []),
        {
          icon: "bar-chart-outline",
          label: t("settings.creatorPanel"),
          hint: t("settings.creatorPanelHint"),
          href: "/creator",
        },
        {
          icon: "sparkles-outline",
          label: t("settings.updateTaste"),
          hint: t("settings.updateTasteHint"),
          href: "/genres",
        },
        {
          icon: "people-outline",
          label: t("settings.switchAccount"),
          onPress: () => setSwitching(true),
        },
        {
          icon: "contrast-outline",
          label: t("settings.theme"),
          hint: t(THEME_TEXT[getThemePref()]),
          onPress: () => setPickingTheme(true),
        },
        {
          icon: "language-outline",
          label: t("settings.language"),
          hint: langLabel(getLangPref()),
          onPress: () => setPickingLang(true),
        },
        {
          icon: "text-outline",
          label: t("settings.titleMode"),
          hint: t(TITLE_MODE_TEXT[getTitleMode()].label),
          onPress: () => setPickingTitles(true),
        },
        {
          icon: "paw-outline",
          label: t("momo.setting"),
          hint: t(momoHidden ? "momo.settingOff" : "momo.settingOn"),
          onPress: () => void setMomoHidden(!momoHidden),
        },
        // Kedi kapalıyken zaten konuşmaz.
        ...(momoHidden
          ? []
          : [
              {
                icon: "chatbox-outline" as const,
                label: t("momo.quiet"),
                hint: t(momoQuiet ? "momo.quietOff" : "momo.quietOn"),
                onPress: () => void setMomoQuiet(!momoQuiet),
              },
            ]),
      ],
    },
    {
      title: t("settings.groupConnections"),
      rows: [
        {
          icon: "link-outline",
          label: t("settings.connections"),
          hint: t("settings.connectionsHint"),
          onPress: () => router.navigate("/library"),
        },
      ],
    },
    {
      title: t("settings.groupSupport"),
      rows: [
        {
          icon: "chatbubble-ellipses-outline",
          label: t("settings.sendFeedback"),
          hint: t("settings.sendFeedbackHint"),
          href: "/feedback",
        },
        {
          icon: "help-circle-outline",
          label: t("settings.howTo"),
          href: "/guide",
        },
        // Web sürümü: bilgisayardan kullanım ve dosya aktarımı (sürükle-bırak). Web'de zaten oradayız.
        ...(Platform.OS === "web"
          ? []
          : [
              {
                icon: "desktop-outline" as const,
                label: t("settings.webVersion"),
                hint: WEB_SITE_LABEL,
                onPress: () => void Linking.openURL(WEB_SITE_URL),
              },
            ]),
      ],
    },
    {
      title: t("settings.groupLegal"),
      rows: [
        {
          icon: "shield-outline",
          label: legalDoc("privacy").title,
          href: "/legal?doc=privacy",
        },
        {
          icon: "document-text-outline",
          label: legalDoc("terms").title,
          href: "/legal?doc=terms",
        },
        {
          icon: "information-circle-outline",
          label: legalDoc("kvkk").title,
          href: "/legal?doc=kvkk",
        },
        {
          icon: "library-outline",
          label: t("dataSources.title"),
          href: "/data-sources",
        },
        {
          icon: "download-outline",
          label: exporting ? t("settings.exporting") : t("settings.exportData"),
          hint: t("settings.exportHint"),
          onPress: exporting ? undefined : downloadData,
        },
        {
          icon: "cloud-upload-outline",
          label: t("restore.fromBackup"),
          hint: t("restore.hint"),
          onPress: restoreData,
        },
      ],
    },
    ...(isAdmin
      ? [
          {
            title: t("settings.groupAdmin"),
            rows: [
              {
                icon: "key-outline",
                label: t("adminMfa.title"),
                hint: t("adminMfa.rowHint"),
                href: "/admin-security",
              },
              {
                icon: "shield-checkmark-outline",
                label: t("settings.moderation"),
                hint: t("settings.moderationHint"),
                href: "/admin",
              },
              {
                icon: "mail-unread-outline",
                label: t("settings.feedbacks"),
                href: "/admin-feedback",
              },
              {
                icon: "megaphone-outline",
                label: t("settings.ads"),
                href: "/admin-ads",
              },
              {
                icon: "hand-left-outline",
                label: t("settings.appeals"),
                href: "/admin-appeals",
              },
              {
                icon: "pulse-outline",
                label: t("adminUsage.title"),
                href: "/admin-usage",
              },
              {
                icon: "shield-checkmark-outline",
                label: t("adminTeam.title"),
                href: "/admin-team",
              },
              {
                icon: "gift-outline",
                label: t("adminMembers.title"),
                href: "/admin-members",
              },
            ] as Row[],
          },
        ]
      : []),
    {
      title: "",
      rows: [
        {
          icon: "log-out-outline",
          label: t("settings.signOut"),
          onPress: confirmSignOut,
        },
        {
          icon: "phone-portrait-outline",
          label: t("settings.signOutAll"),
          hint: t("settings.signOutAllHint"),
          onPress: confirmSignOutAll,
        },
        {
          icon: "refresh-circle-outline",
          label: resetting ? t("settings.resetting") : t("settings.resetAccount"),
          hint: t("settings.resetHint"),
          danger: true,
          onPress: resetting ? undefined : confirmReset,
        },
        {
          icon: "trash-outline",
          label: deleting ? t("settings.deleting") : t("settings.deleteMine"),
          danger: true,
          onPress: deleting ? undefined : confirmDelete,
        },
      ],
    },
  ];

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {groups.map((g, gi) => (
          <View key={gi} style={styles.group}>
            {g.title ? <Text style={styles.groupTitle}>{g.title}</Text> : null}
            <View style={styles.card}>
              {g.rows.map((r, i) => (
                <Pressable
                  key={r.label}
                  onPress={r.onPress ?? (r.href ? () => router.push(r.href!) : undefined)}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
                >
                  <Ionicons name={r.icon} size={20} color={r.danger ? colors.danger : colors.textSoft} />
                  <View style={styles.flex}>
                    <Text style={[styles.label, r.danger && styles.danger]}>{r.label}</Text>
                    {r.hint ? <Text style={styles.hint}>{r.hint}</Text> : null}
                  </View>
                  {r.danger ? null : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
                </Pressable>
              ))}
            </View>
          </View>
        ))}
        <Text style={styles.version}>Momenta {Constants.expoConfig?.version ?? ""}</Text>
      </ScrollView>
      <Modal visible={switching} transparent animationType="slide" onRequestClose={() => setSwitching(false)}>
        <Pressable
          style={styles.switchBackdrop}
          onPress={() => setSwitching(false)}
          accessible={false}
          onAccessibilityEscape={() => setSwitching(false)}
        >
          <Pressable style={styles.switchSheet} onPress={() => {}} accessible={false}>
            <Text style={styles.switchTitle}>{t("settings.accounts")}</Text>
            <AccountSwitcher currentUserId={session?.user.id} onDone={() => setSwitching(false)} />
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={pickingTheme} transparent animationType="slide" onRequestClose={() => setPickingTheme(false)}>
        <Pressable
          style={styles.switchBackdrop}
          onPress={() => setPickingTheme(false)}
          accessible={false}
          onAccessibilityEscape={() => setPickingTheme(false)}
        >
          <Pressable style={styles.switchSheet} onPress={() => {}} accessible={false}>
            <Text style={styles.switchTitle}>{t("settings.theme")}</Text>
            <View style={styles.card}>
              {THEME_PREFS.map((p, i) => (
                <Pressable
                  key={p}
                  onPress={() => {
                    setPickingTheme(false);
                    setThemePref(p).catch((e) => logError(e, "settings.theme"));
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: getThemePref() === p }}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
                >
                  <Text style={[styles.label, styles.flex]}>{t(THEME_TEXT[p])}</Text>
                  {getThemePref() === p ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </View>
            <Text style={styles.hint}>{t("settings.themeHint")}</Text>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={pickingLang} transparent animationType="slide" onRequestClose={() => setPickingLang(false)}>
        <Pressable
          style={styles.switchBackdrop}
          onPress={() => setPickingLang(false)}
          accessible={false}
          onAccessibilityEscape={() => setPickingLang(false)}
        >
          <Pressable style={styles.switchSheet} onPress={() => {}} accessible={false}>
            <Text style={styles.switchTitle}>{t("settings.language")}</Text>
            <View style={styles.card}>
              {LANG_PREFS.map((p, i) => (
                <Pressable
                  key={p}
                  onPress={() => {
                    setPickingLang(false);
                    // Seçim kaydedilir ve arayüz yeni dilde yeniden kurulur.
                    setLangPref(p);
                  }}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
                >
                  <Text style={[styles.label, styles.flex]}>{langLabel(p)}</Text>
                  {getLangPref() === p ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={pickingTitles} transparent animationType="slide" onRequestClose={() => setPickingTitles(false)}>
        <Pressable
          style={styles.switchBackdrop}
          onPress={() => setPickingTitles(false)}
          accessible={false}
          onAccessibilityEscape={() => setPickingTitles(false)}
        >
          <Pressable style={styles.switchSheet} onPress={() => {}} accessible={false}>
            <Text style={styles.switchTitle}>{t("settings.titleMode")}</Text>
            <Text style={styles.hint}>{t("settings.titleModeHint")}</Text>
            <View style={styles.card}>
              {TITLE_MODES.map((m, i) => (
                <Pressable
                  key={m}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: getTitleMode() === m }}
                  onPress={() => {
                    setPickingTitles(false);
                    // Seçim kaydedilir; ekranlar verileri yeni adlarla yeniden yükler.
                    setTitleMode(m);
                  }}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && { opacity: 0.6 }]}
                >
                  <View style={styles.flex}>
                    <Text style={styles.label}>{t(TITLE_MODE_TEXT[m].label)}</Text>
                    <Text style={styles.hint}>{t(TITLE_MODE_TEXT[m].hint)}</Text>
                  </View>
                  {getTitleMode() === m ? <Ionicons name="checkmark" size={20} color={colors.accent} /> : null}
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: HEADER_SPACE, gap: 22, paddingBottom: 40 },
  group: { gap: 8 },
  groupTitle: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
    marginLeft: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flex: { flex: 1 },
  label: { color: colors.text, fontSize: 15, fontWeight: "600" },
  hint: { color: colors.textMuted, fontSize: 12, marginTop: 1 },
  danger: { color: colors.danger },
  version: { color: colors.textMuted, fontSize: 12, textAlign: "center" },
  switchBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "flex-end",
  },
  switchSheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 40,
    gap: 12,
  },
  switchTitle: { color: colors.text, fontSize: 18, fontFamily: fonts.display },
});
