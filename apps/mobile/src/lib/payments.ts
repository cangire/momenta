import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { logError } from "@/lib/report-error";
import { supabase } from "@/lib/supabase";

/**
 * Satın almalar açık mı? Yönetici uzaktan açıp kapatır (app_config.payments_open); mağazadaki ürünler onaylı kalır.
 * Ayar yoksa açık sayılır; okunamadıysa null döner ve satış başlatılmaz.
 */
export async function getPaymentsOpen(): Promise<boolean | null> {
  try {
    const { data, error } = await supabase.from("app_config").select("value").eq("key", "payments_open").maybeSingle();
    if (error) throw error;
    return data?.value !== false;
  } catch (e) {
    logError(e, "payments.open");
    return null;
  }
}

/** Ekrana her dönüldüğünde yenilenir; yüklenirken undefined. */
export function usePaymentsOpen(): boolean | null | undefined {
  const [open, setOpen] = useState<boolean | null | undefined>(undefined);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      getPaymentsOpen().then((o) => !cancelled && setOpen(o));
      return () => {
        cancelled = true;
      };
    }, []),
  );
  return open;
}
