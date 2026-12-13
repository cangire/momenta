import { Alert } from "react-native";

import { AiPausedError } from "@/lib/ai-error";
import { t } from "@/lib/i18n";
import { Sentry } from "@/lib/sentry";

/**
 * Hataları sessizce yutmak yerine:
 * - `logError`: arka plan işi başarısız (kullanıcı bir şey beklemiyor) → yalnızca Sentry'ye yaz.
 * - `showError`: kullanıcının başlattığı işlem başarısız → Sentry'ye yaz ve kısa uyarı göster.
 * `where`: hatanın yeri (Sentry'de etiket), ör. "onboarding.restoreBackup".
 */
// Bağlantı kopması gibi geçici ağ hataları Sentry'yi doldurmasın (kod hatası değil).
const NETWORK = /network request failed|failed to fetch|load failed|networkerror|timed? ?out|FunctionsFetchError/i;

export function logError(e: unknown, where: string) {
  // Yapay zekâ acil durdurması beklenen bir durum: Sentry'yi doldurmasın.
  if (e instanceof AiPausedError) return;
  const o = (e ?? {}) as { name?: unknown; message?: unknown };
  const msg = typeof e === "object" ? `${String(o.name ?? "")} ${String(o.message ?? "")}` : String(e);
  if (!NETWORK.test(msg)) Sentry.captureException(e, { tags: { where } });
  if (__DEV__) console.warn(`[${where}]`, e);
}

export function showError(e: unknown, where: string, message?: string) {
  logError(e, where);
  Alert.alert(t("common.error"), message ?? t("common.errorGeneric"));
}
