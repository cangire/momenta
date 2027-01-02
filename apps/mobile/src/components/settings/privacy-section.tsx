import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert } from "react-native";

import { SettingsPage } from "@/components/settings/parts";
import { t } from "@/lib/i18n";
import { getHideReadReceipts, setHideReadReceipts } from "@/lib/social";

/** Ayarlar → Gizlilik: kim görür, kim yazar, kim sessizde ya da engelli. */
export function PrivacySection() {
  const [hideReceipts, setHideReceipts] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getHideReadReceipts().then((h) => !cancelled && setHideReceipts(h));
      return () => {
        cancelled = true;
      };
    }, []),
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

  return (
    <SettingsPage
      groups={[
        [
          {
            icon: "lock-closed-outline",
            label: t("settings.privateAndComments"),
            hint: t("settings.privateAndCommentsHint"),
            href: "/privacy-settings",
          },
          {
            icon: "eye-outline",
            label: t("settings.receipts"),
            hint: hideReceipts === null ? undefined : hideReceipts ? t("settings.off") : t("settings.on"),
            onPress: hideReceipts === null ? undefined : toggleReceipts,
          },
        ],
        [
          { icon: "volume-mute-outline", label: t("muted.title"), hint: t("muted.settingsHint"), href: "/muted" },
          { icon: "ban-outline", label: t("blocked.title"), hint: t("blocked.settingsHint"), href: "/blocked" },
        ],
        [
          {
            icon: "hand-left-outline",
            label: t("settings.removedPosts"),
            hint: t("settings.appealHint"),
            href: "/appeals",
          },
        ],
      ]}
    />
  );
}
