import { Fragment, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";

import { colors } from "@/constants/colors";
import { getLocale, loadLangPref, onLocaleChange, type Lang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Bildirim metinleri için kullanıcının dilini profile yazar (sunucu push / bildirim üretirken okur). */
async function syncProfileLocale(lang: Lang) {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return;
  await supabase.from("profiles").update({ locale: lang }).eq("id", userId);
}

/**
 * Kayıtlı dil seçimini yükler; dil değişince bütün ağacı yeniden kurar (`key`), böylece `t()` çağrıları ve
 * React Compiler'ın önbelleğe aldığı metinler yeni dilde yeniden hesaplanır.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang | null>(null);

  useEffect(() => {
    const off = onLocaleChange((next) => {
      setLang(next);
      syncProfileLocale(next).catch(() => {});
    });
    loadLangPref().then((l) => setLang(l));
    // Oturum açılınca (ya da hesap değişince) profildeki dili güncelle.
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "INITIAL_SESSION") {
        setTimeout(() => syncProfileLocale(getLocale()).catch(() => {}), 0);
      }
    });
    return () => {
      off();
      data.subscription.unsubscribe();
    };
  }, []);

  if (lang === null) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return <Fragment key={lang}>{children}</Fragment>;
}
