import type { SearchResult } from "@momenta/shared";

import { isHiddenType } from "@/lib/hidden-cache";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export type Suggestion = SearchResult & { reason: string };

/** Kişiye özel öneriler ("Bunlar ilgini çekebilir"); sunucu birkaç saat önbellekte tutar. */
export async function getSuggestions(refresh = false): Promise<Suggestion[]> {
  const { data, error } = await supabase.functions.invoke<{ results: Suggestion[] }>("suggestions", {
    body: { refresh },
  });
  if (error || !data) throw new Error(t("suggestionsLib.loadFailed"));
  return data.results.filter((r) => !isHiddenType(r.type));
}
