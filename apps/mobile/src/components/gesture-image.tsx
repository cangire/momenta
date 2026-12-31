import { type ComponentProps, createContext, useContext, useLayoutEffect, useRef } from "react";
import { Animated } from "react-native";

/** Jest başlamadan beklenecek bir resim bildirir; dönen işlev resim gelince çağrılır (lib/momo-gesture.ts, `hold`). */
export const GestureGate = createContext<() => () => void>(() => () => {});

/** Jestle birlikte beliren resim: yüklenmeden jest oynamaya başlamaz, yoksa telefonda gövdenin yeri bir an boş kalıyor. */
export function GestureImage(props: ComponentProps<typeof Animated.Image>) {
  const hold = useContext(GestureGate);
  const free = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const release = hold();
    free.current = release;
    return release;
  }, [hold]);
  const done = () => free.current?.();
  return <Animated.Image fadeDuration={0} {...props} onLoad={done} onError={done} />;
}
