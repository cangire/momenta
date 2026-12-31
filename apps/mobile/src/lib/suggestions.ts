import type { SearchResult } from "@momenta/shared";

import { AI_PAUSED, AiPausedError } from "@/lib/ai-error";
import { t } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export type Suggestion = SearchResult & { reason: string };

/**
 * Kişiye özel öneriler ("Bunlar ilgini çekebilir"); sunucu birkaç saat önbellekte tutar. Kapatılan türler burada
 * ELENMEZ, ekranda süzülür (useHiddenTypes): burada elenirse tür yeniden açılınca liste yeniden yüklenene kadar gelmez.
 */
export async function getSuggestions(refresh = false): Promise<Suggestion[]> {
  const { data, error } = await supabase.functions.invoke<{ results: Suggestion[] }>("suggestions", {
    body: { refresh },
  });
  if (error || !Array.isArray(data?.results)) {
    const body = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    if (body?.error === AI_PAUSED) throw new AiPausedError();
    throw new Error(t("suggestionsLib.loadFailed"));
  }
  return data.results;
}
