import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text } from "react-native";

import { SettingsPage, type SettingsRow } from "@/components/settings/parts";
import { colors } from "@/constants/colors";
import { getAdminAccess } from "@/lib/admin-access";
import { t } from "@/lib/i18n";
import { usePaymentsOpen } from "@/lib/payments";
import { useAuth } from "@/providers/auth-provider";

/**
 * Ayarlar: kategoriler. Ayrıntılar `settings/[section]` sayfalarında; buraya profilin sağ üstündeki dişliden gelinir.
 * Yeni ayar bu sayfaya değil, ait olduğu kategoriye eklenir.
 */
export default function SettingsScreen() {
  const { signOut } = useAuth();
  const [isAdmin, setIsAdmin] = useState(false);
  // Satış kapalıyken üyelik satırı gösterilmez.
  const selling = usePaymentsOpen() !== false;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getAdminAccess().then((a) => !cancelled && a && setIsAdmin(a !== "none"));
      return () => {
        cancelled = true;
      };
    }, []),
  );

  function confirmSignOut() {
    Alert.alert(t("settings.signOut"), t("settings.signOutBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("settings.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  }

  const personal: SettingsRow[] = [
    {
      icon: "person-outline",
      label: t("settings.groupAccount"),
      hint: t("settings.accountHint"),
      href: "/settings/account",
    },
    {
      icon: "lock-closed-outline",
      label: t("privacy.title"),
      hint: t("settings.privacyHint"),
      href: "/settings/privacy",
    },
    {
      icon: "notifications-outline",
      label: t("settings.notifications"),
      hint: t("settings.notificationsHint"),
      href: "/notification-settings",
    },
    {
      icon: "contrast-outline",
      label: t("settings.groupAppearance"),
      hint: t("settings.appearanceHint"),
      href: "/settings/appearance",
    },
    {
      icon: "apps-outline",
      label: t("settings.groupContent"),
      hint: t("settings.contentHint"),
      href: "/settings/content",
    },
    {
      icon: "link-outline",
      label: t("settings.groupConnections"),
      hint: t("settings.connections"),
      onPress: () => router.navigate("/library"),
    },
  ];

  const plans: SettingsRow[] = [
    {
      icon: "bar-chart-outline",
      label: t("settings.creatorPanel"),
      hint: t("settings.creatorPanelHint"),
      href: "/creator",
    },
  ];
  if (selling)
    plans.unshift({
      icon: "star-outline",
      label: t("settings.membership"),
      hint: t("settings.membershipHint"),
      href: "/membership",
    });

  const about: SettingsRow[] = [
    {
      icon: "help-circle-outline",
      label: t("settings.groupSupport"),
      hint: t("settings.supportHint"),
      href: "/settings/help",
    },
    {
      icon: "document-text-outline",
      label: t("settings.groupLegal"),
      hint: t("settings.legalHint"),
      href: "/settings/legal",
    },
  ];
  if (isAdmin)
    about.push({ icon: "shield-checkmark-outline", label: t("settings.groupAdmin"), href: "/settings/admin" });

  return (
    <SettingsPage
      groups={[
        personal,
        plans,
        about,
        [{ icon: "log-out-outline", label: t("settings.signOut"), onPress: confirmSignOut }],
      ]}
      footer={<Text style={styles.version}>Momenta {Constants.expoConfig?.version ?? ""}</Text>}
    />
  );
}

const styles = StyleSheet.create({
  version: { color: colors.textMuted, fontSize: 12, textAlign: "center" },
});
