/// <reference types="jest" />
// Jest kurulumu (package.json → jest.setupFiles). Üstteki satır testlerdeki describe / expect tiplerini tsc'ye tanıtır.
import { setLangPref } from "@/lib/i18n";

// Yerel depolama yok: AsyncStorage bellekte.
jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// Cihaz dili ortama göre değişir (CI'da İngilizce); metin beklentileri Türkçe yazıldı.
setLangPref("tr");
