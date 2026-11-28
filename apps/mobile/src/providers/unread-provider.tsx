import type { RecommendationThread } from "@momenta/shared";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { getMyGroups } from "@/lib/groups";
import { getThreads } from "@/lib/social";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/auth-provider";

interface UnreadState {
  /** Okunmamış öneri + mesaj sayısı (Akış rozeti). */
  count: number;
  /** Son 30 günde gelen öneriler: okunmamışlar önce, sonra en yeni. */
  incoming: RecommendationThread[];
  /** Okunmamış bir şeyi olan en son sohbet (gelen ya da gönderilen öneri). */
  latestUnread: RecommendationThread | null;
  refresh: () => void;
}

const UnreadContext = createContext<UnreadState>({ count: 0, incoming: [], latestUnread: null, refresh: () => {} });

// Anlık güncellemeler realtime + uygulamaya dönüşte; yoklama yalnızca kaçanlar için emniyet ağı.
const POLL_MS = 5 * 60_000;
const RECENT_MS = 30 * 24 * 60 * 60 * 1000;
export const unreadOf = (t: RecommendationThread) => t.unread + (t.direction === "received" && !t.recReadAt ? 1 : 0);

/**
 * Önerilerin okunmamış durumunu tek yerde tutar: sekme rozeti, ana sayfa kartı ve Akış'taki giriş
 * aynı sayıyı gösterir. Uygulama öne gelince ve dakikada bir tazelenir; okuyan ekranlar refresh() çağırır.
 */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [state, setState] = useState<Omit<UnreadState, "refresh">>({ count: 0, incoming: [], latestUnread: null });

  const refresh = useCallback(() => {
    if (!myId) return;
    Promise.all([getThreads(myId), getMyGroups().catch(() => [])])
      .then(([threads, groups]) =>
        setState({
          latestUnread:
            threads
              .filter((t) => unreadOf(t) > 0)
              .sort((a, b) => (b.lastMessage?.at ?? b.createdAt).localeCompare(a.lastMessage?.at ?? a.createdAt))[0] ??
            null,
          // Akış rozeti: öneri + mesaj + grup mesajları.
          count: threads.reduce((n, t) => n + unreadOf(t), 0) + groups.reduce((n, g) => n + g.unread, 0),
          incoming: threads
            .filter(
              (t) =>
                t.direction === "received" && (unreadOf(t) > 0 || Date.now() - Date.parse(t.createdAt) < RECENT_MS),
            )
            .sort(
              (a, b) =>
                Number(unreadOf(b) > 0) - Number(unreadOf(a) > 0) ||
                (b.lastMessage?.at ?? b.createdAt).localeCompare(a.lastMessage?.at ?? a.createdAt),
            ),
        }),
      )
      .catch(() => {});
  }, [myId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    // Art arda gelen olayları (ör. hızlı mesajlaşma) tek yenilemede topla.
    let pending: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (pending) return;
      pending = setTimeout(() => {
        pending = null;
        refresh();
      }, 800);
    };
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    // Yeni öneri ya da mesaj anında gelsin (RLS: yalnızca bana ait olanların olayları).
    const channel = myId
      ? supabase
          .channel(`unread:${myId}`)
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "recommendations", filter: `to_user=eq.${myId}` },
            soon,
          )
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "recommendation_messages" }, soon)
          .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_group_messages" }, soon)
          .subscribe()
      : null;
    return () => {
      clearInterval(timer);
      if (pending) clearTimeout(pending);
      sub.remove();
      if (channel) supabase.removeChannel(channel);
    };
  }, [refresh, myId]);

  return <UnreadContext.Provider value={{ ...state, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
