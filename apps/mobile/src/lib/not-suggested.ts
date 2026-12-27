import type { MediaType } from "@momenta/shared";
import { useSyncExternalStore } from "react";

import { supabase } from "@/lib/supabase";

/**
 * "Bunu bana önerme": önerilerde görünmesi istenmeyen içerikler (not_suggested). Bugün gelenler, Keşfet, ana sayfa rafları,
 * Yakında ve kişisel öneriler bunları göstermez; arama, kütüphane ve arkadaş paylaşımları etkilenmez.
 * Liste uygulama açılınca bir kez okunur (NotSuggestedBar) ve bütün ekranlar aynı kümeyi kullanır.
 */
export interface NotSuggestedItem {
  id: string;
  title: string;
}

interface State {
  userId: string | null;
  ids: ReadonlySet<string>;
  /** Az önce gizlenen: altta "Geri al" çubuğu. */
  last: NotSuggestedItem | null;
}

const EMPTY: State = { userId: null, ids: new Set(), last: null };
let state = EMPTY;
/** Her değişiklikte artar: okuma sürerken yapılan seçimi eski yanıt ezmesin. */
let version = 0;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  version++;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const getIds = () => state.ids;
const getLast = () => state.last;

export const useNotSuggested = () => useSyncExternalStore(subscribe, getIds, getIds);
export const useLastNotSuggested = () => useSyncExternalStore(subscribe, getLast, getLast);

export function clearNotSuggested() {
  set(EMPTY);
}

export async function loadNotSuggested(userId: string): Promise<void> {
  // Hesap değişince önceki hesabın seçimleri hemen kalkar.
  if (state.userId !== userId) set({ ...EMPTY, userId });
  const started = version;
  const { data, error } = await supabase
    .from("not_suggested")
    .select("media_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  if (version !== started) return;
  set({ ...state, ids: new Set((data ?? []).map((r) => r.media_id as string)) });
}

const without = (id: string) => new Set([...state.ids].filter((x) => x !== id));

/** Hemen gizler; kaydedilemezse geri getirir ve hatayı fırlatır. */
export async function notSuggest(userId: string, item: NotSuggestedItem): Promise<void> {
  set({ ...state, ids: new Set(state.ids).add(item.id), last: item });
  const { error } = await supabase
    .from("not_suggested")
    .upsert({ user_id: userId, media_id: item.id }, { onConflict: "user_id,media_id", ignoreDuplicates: true });
  if (!error) return;
  set({ ...state, ids: without(item.id), last: state.last?.id === item.id ? null : state.last });
  throw error;
}

/** Yeniden önerilebilir yapar; kaydedilemezse gizli kalır ve hatayı fırlatır. */
export async function suggestAgain(userId: string, id: string): Promise<void> {
  set({ ...state, ids: without(id), last: state.last?.id === id ? null : state.last });
  const { error } = await supabase.from("not_suggested").delete().eq("user_id", userId).eq("media_id", id);
  if (!error) return;
  set({ ...state, ids: new Set(state.ids).add(id) });
  throw error;
}

export function dismissLast(id: string) {
  if (state.last?.id === id) set({ ...state, last: null });
}

export interface NotSuggestedMedia extends NotSuggestedItem {
  type: MediaType;
  posterUrl: string | null;
}

/** Ayarlar → Önerilmeyenler: en son gizlenen önce. */
export async function listNotSuggested(userId: string): Promise<NotSuggestedMedia[]> {
  const { data, error } = await supabase
    .from("not_suggested")
    .select("media:media_items(id, type, title:title_l, poster_url:poster_l)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  type Row = { media: { id: string; type: MediaType; title: string; poster_url: string | null } | null };
  return ((data ?? []) as unknown as Row[]).flatMap(({ media: m }) =>
    m ? [{ id: m.id, type: m.type, title: m.title, posterUrl: m.poster_url }] : [],
  );
}
