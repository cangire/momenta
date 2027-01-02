import { type ComponentProps, createContext, useContext, useLayoutEffect, useRef } from "react";
import { Animated } from "react-native";

/** Jest başlamadan beklenecek bir resim bildirir; dönen işlev resim gelince, gelmezse `true` ile çağrılır (lib/momo-play.ts, `hold`). */
export const GestureGate = createContext<() => (failed?: boolean) => void>(() => () => {});

/** Jestle birlikte beliren resim: yüklenmeden jest oynamaya başlamaz, yoksa telefonda gövdenin yeri bir an boş kalıyor. */
export function GestureImage(props: ComponentProps<typeof Animated.Image>) {
  const hold = useContext(GestureGate);
  const free = useRef<((failed?: boolean) => void) | null>(null);
  useLayoutEffect(() => {
    const release = hold();
    free.current = release;
    return () => release();
  }, [hold]);
  return (
    <Animated.Image fadeDuration={0} {...props} onLoad={() => free.current?.()} onError={() => free.current?.(true)} />
  );
}
