import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import type { ComponentType } from "react";

import { AccountSection } from "@/components/settings/account-section";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { AdminSection, ContentSection, HelpSection, LegalSection } from "@/components/settings/link-sections";
import { PrivacySection } from "@/components/settings/privacy-section";
import { t, type TKey } from "@/lib/i18n";

const SECTIONS: Record<string, { title: TKey; Body: ComponentType }> = {
  account: { title: "settings.groupAccount", Body: AccountSection },
  privacy: { title: "privacy.title", Body: PrivacySection },
  appearance: { title: "settings.groupAppearance", Body: AppearanceSection },
  content: { title: "settings.groupContent", Body: ContentSection },
  help: { title: "settings.groupSupport", Body: HelpSection },
  legal: { title: "settings.groupLegal", Body: LegalSection },
  admin: { title: "settings.groupAdmin", Body: AdminSection },
};

/** Ayarlar'ın bir kategorisi; satırları `components/settings` altında. */
export default function SettingsSectionScreen() {
  const { section } = useLocalSearchParams<{ section: string }>();
  const found = Object.hasOwn(SECTIONS, section) ? SECTIONS[section] : null;
  if (!found) return <Redirect href="/settings" />;
  const { title, Body } = found;
  return (
    <>
      <Stack.Screen options={{ headerTitle: t(title) }} />
      <Body />
    </>
  );
}
