import { useCallback, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** Son mesaja bu kadar yakınken yeni mesaj gelince liste sona kayar. */
const NEAR = 120;

interface Endable {
  scrollToEnd(o?: { animated?: boolean }): void;
}

/**
 * Sohbet listesi: sondayken yeni mesajla birlikte sona kayar; kullanıcı yukarıda eski mesajları okurken yerinde kalır
 * ve "son mesaja dön" düğmesi çıkar. `lastId` en son mesaj: uzaktayken değişirse `fresh` olur ("Yeni mesaj").
 */
export function useStickToEnd(lastId: string | undefined) {
  const node = useRef<Endable | null>(null);
  const attach = useCallback((next: Endable | null) => {
    node.current = next;
  }, []);
  const stick = useRef(true);
  const y = useRef(0);
  // Uzaklaşıldığı andaki son mesaj; null: sondayız.
  const [left, setLeft] = useState<{ lastId: string | undefined } | null>(null);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      const up = contentOffset.y < y.current - 1;
      y.current = contentOffset.y;
      if (contentSize.height - layoutMeasurement.height - contentOffset.y <= NEAR) {
        stick.current = true;
        setLeft(null);
      } else if (up) {
        // Yalnızca yukarı kaydırınca bırakılır: liste uzarken de sondan uzak görünür ama o kullanıcının işi değil.
        stick.current = false;
        setLeft((prev) => prev ?? { lastId });
      }
    },
    [lastId],
  );
  const onContentSizeChange = useCallback(() => {
    if (stick.current) node.current?.scrollToEnd({ animated: false });
  }, []);
  /** Son mesaja dön (düğme ya da kendi mesajını gönderince). */
  const toEnd = useCallback(() => {
    stick.current = true;
    setLeft(null);
    node.current?.scrollToEnd({ animated: false });
  }, []);

  return {
    list: { ref: attach, onScroll, onContentSizeChange, scrollEventThrottle: 50 },
    toEnd,
    away: left !== null,
    fresh: left !== null && left.lastId !== lastId,
  };
}
