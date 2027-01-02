import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { ChoiceSheet, SettingsPage, type SettingsRow } from "@/components/settings/parts";
import { getLangPref, setLangPref, t, type LangPref, type TKey } from "@/lib/i18n";
import { setMomoHidden, setMomoQuiet, useMomoHidden, useMomoQuiet } from "@/lib/momo";
import { usePaymentsOpen } from "@/lib/payments";
import { logError } from "@/lib/report-error";
import { getThemePref, setThemePref, type ThemePref } from "@/lib/theme";
import { getHideTitleMemes, setHideTitleMemes } from "@/lib/title-memes-pref";
import { getTitleMode, setTitleMode, TITLE_MODES, type TitleMode } from "@/lib/title-mode";
import { useAuth } from "@/providers/auth-provider";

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

/** Ayarlar → Görünüm: tema, dil, içerik adları, Momo ve destekçilere özel görünüm seçenekleri. */
export function AppearanceSection() {
  const { profile } = useAuth();
  const supporter = !!profile?.is_supporter;
  const momoHidden = useMomoHidden();
  const momoQuiet = useMomoQuiet();
  const [picking, setPicking] = useState<"theme" | "lang" | "titles" | null>(null);
  const [hideMemes, setHideMemes] = useState<boolean | null>(null);
  // Satış kapalıyken yalnızca üyelere açık ayarlar üye olmayana gösterilmez.
  const supporterRows = usePaymentsOpen() !== false || supporter;
  const close = () => setPicking(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getHideTitleMemes().then((h) => !cancelled && setHideMemes(h));
      return () => {
        cancelled = true;
      };
    }, []),
  );

  function toggleMemes() {
    setHideMemes(!hideMemes);
    setHideTitleMemes(!hideMemes);
  }

  const momoRows: SettingsRow[] = [
    {
      icon: "paw-outline",
      label: t("momo.setting"),
      hint: t(momoHidden ? "momo.settingOff" : "momo.settingOn"),
      onPress: () => void setMomoHidden(!momoHidden),
    },
  ];
  // Kedi kapalıyken zaten konuşmaz.
  if (!momoHidden)
    momoRows.push({
      icon: "chatbox-outline",
      label: t("momo.quiet"),
      hint: t(momoQuiet ? "momo.quietOff" : "momo.quietOn"),
      onPress: () => void setMomoQuiet(!momoQuiet),
    });

  return (
    <>
      <SettingsPage
        groups={[
          [
            {
              icon: "contrast-outline",
              label: t("settings.theme"),
              hint: t(THEME_TEXT[getThemePref()]),
              onPress: () => setPicking("theme"),
            },
            {
              icon: "language-outline",
              label: t("settings.language"),
              hint: langLabel(getLangPref()),
              onPress: () => setPicking("lang"),
            },
            {
              icon: "text-outline",
              label: t("settings.titleMode"),
              hint: t(TITLE_MODE_TEXT[getTitleMode()].label),
              onPress: () => setPicking("titles"),
            },
          ],
          momoRows,
          supporterRows
            ? [
                {
                  icon: "snow-outline",
                  label: t("supporterTheme.title"),
                  hint: supporter ? t("supporterTheme.settingsHint") : t("settings.supporterOnly"),
                  href: "/supporter-theme",
                },
                {
                  icon: "images-outline",
                  label: t("settings.hideTitleMemes"),
                  hint: !supporter
                    ? t("settings.supporterOnly")
                    : hideMemes
                      ? t("settings.hideTitleMemesOn")
                      : t("settings.hideTitleMemesOff"),
                  onPress: !supporter ? () => router.push("/membership") : hideMemes === null ? undefined : toggleMemes,
                },
              ]
            : [],
        ]}
      />
      <ChoiceSheet
        visible={picking === "theme"}
        title={t("settings.theme")}
        hint={t("settings.themeHint")}
        options={THEME_PREFS.map((p) => ({ key: p, label: t(THEME_TEXT[p]) }))}
        selected={getThemePref()}
        onPick={(p) => void setThemePref(p).catch((e) => logError(e, "settings.theme"))}
        onClose={close}
      />
      {/* Dil ve içerik adı seçimi kaydedilir; arayüz yeni seçimle yeniden kurulur. */}
      <ChoiceSheet
        visible={picking === "lang"}
        title={t("settings.language")}
        options={LANG_PREFS.map((p) => ({ key: p, label: langLabel(p) }))}
        selected={getLangPref()}
        onPick={(p) => void setLangPref(p)}
        onClose={close}
      />
      <ChoiceSheet
        visible={picking === "titles"}
        title={t("settings.titleMode")}
        hint={t("settings.titleModeHint")}
        options={TITLE_MODES.map((m) => ({
          key: m,
          label: t(TITLE_MODE_TEXT[m].label),
          hint: t(TITLE_MODE_TEXT[m].hint),
        }))}
        selected={getTitleMode()}
        onPick={(m) => void setTitleMode(m)}
        onClose={close}
      />
    </>
  );
}
