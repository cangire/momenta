import { useEffect, useRef, type RefObject } from "react";
import {
  Keyboard,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";

/** Kutunun altı görünen alanın (`limit`) altındaysa sayfanın ne kadar kayması gerektiği. */
export const revealBy = (bottom: number, limit: number) => Math.max(0, Math.round(bottom - limit));

/**
 * Klavye açılınca yazılan kutu klavyenin (ve üstündeki `footer` yüksekliğindeki düğmenin) arkasında kalmasın:
 * sayfayı gerektiği kadar kaydırır. Dönen işleyiciler ScrollView'a verilir.
 */
export function useRevealInput(scroll: RefObject<ScrollViewInstance | null>, footer: number, enabled = true) {
  const offset = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    const sub = Keyboard.addListener("keyboardDidShow", (e) => {
      TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
        const by = revealBy(y + h, e.endCoordinates.screenY - footer - 12);
        if (by) scroll.current?.scrollTo({ y: offset.current + by, animated: true });
      });
    });
    return () => sub.remove();
  }, [scroll, footer, enabled]);
  return {
    scrollEventThrottle: 32,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
  };
}
