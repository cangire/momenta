import { MEDIA_TYPES, type MediaType } from "@momenta/shared";

import { setHiddenCache } from "@/lib/hidden-cache";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

export { isHiddenType } from "@/lib/hidden-cache";

/**
 * İlgilenmediğim türler (profiles.hidden_types): arama, keşif, ana sayfa rafları ve öneriler bu türleri göstermez.
 * Kütüphanedeki kayıtlar silinmez.
 */

export function useHiddenTypes(): Set<string> {
  const { profile } = useAuth();
  return new Set(profile?.hidden_types ?? []);
}

/** Kapatılmamış türler (keşif ve ayar ekranı için sırayla). */
export const visibleTypes = (hidden: Set<string>): MediaType[] =>
  MEDIA_TYPES.filter((t) => !hidden.has(t));

export async function saveHiddenTypes(userId: string, types: string[]) {
  const { error } = await supabase
    .from("profiles")
    .update({ hidden_types: types })
    .eq("id", userId);
  if (error) throw error;
  setHiddenCache(types);
}
