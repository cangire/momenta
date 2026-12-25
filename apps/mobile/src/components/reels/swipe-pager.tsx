import { useRef } from "react";
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";

/**
 * Görünmez sayfalayıcı: videonun çevresindeki boşlukta kaydırarak geçiş. iOS'un kendi kaydırma görünümü (sayfalı,
 * 3 sayfa, hep ortada durur): kaydırma bitince hangi yana gidildiyse önceki / sonraki video açılır ve sayfalayıcı
 * sessizce ortaya döner. JS dokunma algılaması (PanResponder, gesture-handler) bu ekranda telefonda tetiklenmiyordu;
 * yerel kaydırma görünümü dikey akıştaki liste gibi her zaman çalışır. Oynatıcı ve düğmeler bunun üstünde durur.
 * axes "y": yukarı kaydırma = sonraki. "xy": ayrıca yatay (tam ekran penceresi 90° döndürülmüş: telefonu yan tutanın
 * "yukarı"sı ekranın sağı, yani sağa kaydırma = sonraki).
 */
export function SwipePager({
  axes,
  width,
  height,
  onSwipe,
}: {
  axes: "y" | "xy";
  width: number;
  height: number;
  onSwipe: (delta: 1 | -1) => void;
}) {
  const vRef = useRef<ScrollViewInstance>(null);
  const hRef = useRef<ScrollViewInstance>(null);
  const vertical = (
    <ScrollView
      ref={vRef}
      style={{ width, height }}
      pagingEnabled
      showsVerticalScrollIndicator={false}
      contentOffset={{ x: 0, y: height }}
      onMomentumScrollEnd={(e) => {
        const page = Math.round(e.nativeEvent.contentOffset.y / height);
        if (page === 1) return;
        // Parmak yukarı (içerik aşağı kaydı) = sonraki.
        onSwipe(page === 2 ? 1 : -1);
        vRef.current?.scrollTo({ y: height, animated: false });
      }}
    >
      <View style={{ width, height: height * 3 }} />
    </ScrollView>
  );
  if (axes === "y") return <View style={StyleSheet.absoluteFill}>{vertical}</View>;
  return (
    <ScrollView
      ref={hRef}
      style={StyleSheet.absoluteFill}
      horizontal
      scrollsToTop={false}
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: width, y: 0 }}
      onMomentumScrollEnd={(e) => {
        const page = Math.round(e.nativeEvent.contentOffset.x / width);
        if (page === 1) return;
        // Parmak sağa (içerik sola kaydı, sayfa 0) = sonraki.
        onSwipe(page === 0 ? 1 : -1);
        hRef.current?.scrollTo({ x: width, animated: false });
      }}
    >
      <View style={{ width, height }} />
      {vertical}
      <View style={{ width, height }} />
    </ScrollView>
  );
}
