/// <reference types="jest" />
// Jest kurulumu (package.json → jest.setupFiles). Üstteki satır testlerdeki describe / expect tiplerini tsc'ye tanıtır.
import { setLangPref } from "@/lib/i18n";

// Yerel depolama yok: AsyncStorage bellekte.
jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// Sentry'nin yerel paketi Jest'te yüklenmez (ESM); görsel gösteren her bileşen hata kaydı için onu içe aktarır.
// Kendi davranışını sınayan testler bunu kendi jest.mock'larıyla ezer.
jest.mock("@/lib/sentry", () => ({
  sentryEnabled: false,
  initSentry: jest.fn(),
  setSentryUser: jest.fn(),
  Sentry: { captureException: jest.fn(), captureMessage: jest.fn(), captureEvent: jest.fn() },
}));

// Cihaz dili ortama göre değişir (CI'da İngilizce); metin beklentileri Türkçe yazıldı.
setLangPref("tr");
