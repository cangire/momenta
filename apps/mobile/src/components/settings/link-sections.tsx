import { Linking, Platform } from "react-native";

import { SettingsPage, type SettingsRow } from "@/components/settings/parts";
import { WEB_SITE_LABEL, WEB_SITE_URL } from "@/constants/site";
import { t } from "@/lib/i18n";
import { shareInvite } from "@/lib/invite";
import { legalDoc } from "@/lib/legal";
import { useAuth } from "@/providers/auth-provider";

/** Ayarlar → İçerik ve öneriler: neyin gösterilip neyin önerileceği. */
export function ContentSection() {
  const rows: SettingsRow[] = [
    { icon: "apps-outline", label: t("contentTypes.title"), hint: t("contentTypes.hint"), href: "/content-types" },
    {
      icon: "sparkles-outline",
      label: t("settings.updateTaste"),
      hint: t("settings.updateTasteHint"),
      href: "/genres",
    },
    { icon: "eye-off-outline", label: t("notSuggested.title"), hint: t("notSuggested.hint"), href: "/not-suggested" },
  ];
  return <SettingsPage groups={[rows]} />;
}

/** Ayarlar → Yardım: geri bildirim, rehber, web sürümü ve davet. */
export function HelpSection() {
  const { profile } = useAuth();
  const rows: SettingsRow[] = [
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
  ];
  const invite: SettingsRow[] = profile
    ? [
        {
          icon: "gift-outline",
          label: t("invite.action"),
          hint: t("invite.hint"),
          onPress: () => shareInvite(profile.username),
        },
      ]
    : [];
  return <SettingsPage groups={[rows, invite]} />;
}

/** Ayarlar → Yasal. */
export function LegalSection() {
  const rows: SettingsRow[] = [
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
  ];
  return <SettingsPage groups={[rows]} />;
}

/** Ayarlar → Yönetim. Satırlar yalnızca bağlantı; her yönetici sayfası yetkiyi kendisi denetler. */
export function AdminSection() {
  const rows: SettingsRow[] = [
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
  ];
  return <SettingsPage groups={[rows]} />;
}
