import type { RecommendationThread } from "@momenta/shared";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { getThreads } from "@/lib/social";
import { useAuth } from "@/providers/auth-provider";

interface UnreadState {
  /** Okunmamış öneri + mesaj sayısı (Akış rozeti). */
  count: number;
  /** Açılmamış ya da okunmamış mesajı olan gelen öneriler, en yeni önce. */
  incoming: RecommendationThread[];
  refresh: () => void;
}

const UnreadContext = createContext<UnreadState>({ count: 0, incoming: [], refresh: () => {} });

const POLL_MS = 60_000;
const unreadOf = (t: RecommendationThread) => t.unread + (t.direction === "received" && !t.recReadAt ? 1 : 0);

/**
 * Önerilerin okunmamış durumunu tek yerde tutar: sekme rozeti, ana sayfa kartı ve Akış'taki giriş
 * aynı sayıyı gösterir. Uygulama öne gelince ve dakikada bir tazelenir; okuyan ekranlar refresh() çağırır.
 */
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const myId = session?.user.id;
  const [state, setState] = useState<{ count: number; incoming: RecommendationThread[] }>({ count: 0, incoming: [] });

  const refresh = useCallback(() => {
    if (!myId) return;
    getThreads(myId)
      .then((threads) =>
        setState({
          count: threads.reduce((n, t) => n + unreadOf(t), 0),
          incoming: threads
            .filter((t) => t.direction === "received" && unreadOf(t) > 0)
            .sort((a, b) => (b.lastMessage?.at ?? b.createdAt).localeCompare(a.lastMessage?.at ?? a.createdAt)),
        }),
      )
      .catch(() => {});
  }, [myId]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [refresh]);

  return <UnreadContext.Provider value={{ ...state, refresh }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
