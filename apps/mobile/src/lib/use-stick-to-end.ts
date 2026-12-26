import { useCallback, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

/** Son mesaja bu kadar yakınken yeni mesaj gelince liste sona kayar. */
const NEAR = 120;

interface Endable {
  getScrollResponder(): unknown;
  scrollToIndex?(o: { index: number; viewPosition?: number; animated?: boolean }): void;
  scrollToOffset?(o: { offset: number; animated?: boolean }): void;
}

/** FlatList.scrollToEnd sonu ölçülmemiş satırları tahmin ederek bulur (uzun sohbet yukarıda kalıyordu): gerçek sona. */
function scrollToRealEnd(list: Endable | null) {
  const view = list?.getScrollResponder() as { scrollToEnd?: (o: object) => void } | null | undefined;
  view?.scrollToEnd?.({ animated: false });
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
    if (stick.current) scrollToRealEnd(node.current);
  }, []);
  /** Son mesaja dön (düğme ya da kendi mesajını gönderince). */
  const toEnd = useCallback(() => {
    stick.current = true;
    setLeft(null);
    scrollToRealEnd(node.current);
  }, []);

  /** Eski bir satıra git (ör. yanıtlanan öneri). Yukarı kaydığı için `onScroll` sondan ayrıldığını kendisi anlar. */
  const toIndex = useCallback((index: number) => {
    if (index >= 0) node.current?.scrollToIndex?.({ index, viewPosition: 0.3, animated: true });
  }, []);
  // Satır henüz çizilmediyse: tahmini yerine git, çizilince yeniden dene.
  const onScrollToIndexFailed = useCallback((info: { index: number; averageItemLength: number }) => {
    node.current?.scrollToOffset?.({ offset: info.averageItemLength * info.index, animated: false });
    setTimeout(() => node.current?.scrollToIndex?.({ index: info.index, viewPosition: 0.3, animated: false }), 100);
  }, []);

  return {
    list: { ref: attach, onScroll, onContentSizeChange, onScrollToIndexFailed, scrollEventThrottle: 50 },
    toEnd,
    toIndex,
    away: left !== null,
    fresh: left !== null && left.lastId !== lastId,
  };
}
