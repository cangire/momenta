import { useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";

import { useReducedMotion } from "@/lib/reduced-motion";

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

/** ScrollView, FlatList ve SectionList'in ortak yanı: hepsi kaydırıcısını verir. */
interface Scrollable {
  getScrollResponder(): unknown;
}

/** Bundan az kaymış liste "en üstte" sayılır. */
const TOP = 20;
/** Bu kadar inince "yukarı çık" düğmesi görünür (yaklaşık iki ekran). */
const FAR = 1400;

/** Listeyi başa götürmek için ortak parça: `list` listeye yayılır, `toTop` başa kaydırır. */
export function useScrollTop() {
  const node = useRef<Scrollable | null>(null);
  const y = useRef(0);
  const [far, setFar] = useState(false);
  const reduced = useReducedMotion();

  // Ekrandaki liste değişince (sekme, ızgara / raf) yenisi baştan başlar.
  const attach = useCallback((next: Scrollable | null) => {
    node.current = next;
    y.current = 0;
    setFar(false);
  }, []);
  const onScroll = useCallback((e: ScrollEvent) => {
    y.current = e.nativeEvent.contentOffset.y;
    setFar(y.current > FAR);
  }, []);
  const toTop = useCallback(
    (animated = true) => {
      const view = node.current?.getScrollResponder() as { scrollTo?: (o: object) => void } | null | undefined;
      view?.scrollTo?.({ x: 0, y: 0, animated: animated && !reduced });
    },
    [reduced],
  );
  const atTop = useCallback(() => y.current <= TOP, []);

  return { list: { ref: attach, onScroll, scrollEventThrottle: 100 }, toTop, atTop, far };
}

/**
 * Alttaki sekmeye, o sekmedeyken yeniden basmak: aşağıdaysan liste başa döner; zaten baştaysan `onTop` çalışır
 * (ana sayfa ve akışta yenile, Ara'da kutuya yaz, kütüphanede süzgeçleri kaldır).
 */
export function useTabRepress(onTop?: () => void) {
  const navigation = useNavigation();
  const { list, toTop, atTop } = useScrollTop();
  useEffect(
    () =>
      // Tür tanımı yalnızca sekme gezgininde var.
      navigation.addListener("tabPress" as never, () => {
        // Başka sekmeden geliniyorsa liste kaldığı yerde kalır.
        if (!navigation.isFocused()) return;
        if (atTop()) onTop?.();
        else toTop();
      }),
    [navigation, onTop, toTop, atTop],
  );
  return { list, toTop };
}
