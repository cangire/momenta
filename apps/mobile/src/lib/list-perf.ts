import { Platform } from "react-native";

/**
 * Uzun listeler için ortak sanallaştırma ayarları (FlatList / SectionList'e yayılır).
 * Ekran dışı satırlar daha erken sökülür, ilk çizim küçük tutulur.
 */
export const listPerf = {
  initialNumToRender: 10,
  maxToRenderPerBatch: 8,
  updateCellsBatchingPeriod: 50,
  windowSize: 7,
};

/**
 * listPerf + yalnızca Android'de ekran dışı görünümleri sök. Başlığında metin kutusu olan
 * ya da ters çevrilmiş listelerde kullanma (odak / sıçrama sorunları çıkarabilir).
 */
export const listPerfClip = {
  ...listPerf,
  removeClippedSubviews: Platform.OS === "android",
};
