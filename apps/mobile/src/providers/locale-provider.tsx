import { Fragment, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";

import { colors } from "@/constants/colors";
import { getLocale, loadLangPref, onLocaleChange, type Lang } from "@/lib/i18n";
import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";
import { loadTitleMode, onTitleModeChange, type TitleMode } from "@/lib/title-mode";

/** Bildirim metinleri için kullanıcının dilini profile yazar (sunucu push / bildirim üretirken okur). */
async function syncProfileLocale(lang: Lang) {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return;
  // Süzgece `locale` konmaz: sütunu okuma izni yok (kişisel tercih), sunucu isteğin tamamını 403 ile reddeder.
  const { error } = await supabase.from("profiles").update({ locale: lang }).eq("id", userId);
  if (error) logError(error, "locale.sync");
}

/**
 * Kayıtlı dil seçimini yükler; dil değişince bütün ağacı yeniden kurar (`key`), böylece `t()` çağrıları ve
 * React Compiler'ın önbelleğe aldığı metinler yeni dilde yeniden hesaplanır.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang | null>(null);
  // İçerik adı tercihi değişince de ağaç yeniden kurulur: ekranlar verileri yeni adlarla yeniden yükler.
  const [titleMode, setTitleModeState] = useState<TitleMode | null>(null);

  useEffect(() => {
    const off = onLocaleChange((next) => {
      setLang(next);
      syncProfileLocale(next).catch(() => {});
    });
    loadLangPref().then((l) => setLang(l));
    const offTitle = onTitleModeChange(setTitleModeState);
    loadTitleMode().then(setTitleModeState);
    // Oturum açılınca (ya da hesap değişince) profildeki dili güncelle.
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        setTimeout(() => syncProfileLocale(getLocale()).catch(() => {}), 0);
      }
    });
    return () => {
      off();
      offTitle();
      data.subscription.unsubscribe();
    };
  }, []);

  if (lang === null || titleMode === null) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return <Fragment key={`${lang}-${titleMode}`}>{children}</Fragment>;
}
