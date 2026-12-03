// Veri sağlayıcısı erişimi kesildi mi: API anahtarı iptal edildiğinde ya da izin kaldırıldığında sağlayıcılar 401 / 403
// döner. Böyle bir yanıt görülünce sağlayıcı başına günde bir kez kaydedilir, yöneticilere bildirim gider ve Sentry'ye
// düşer; kullanıcılardan önce haber alınır. Kayıt hatası asıl isteği bozmaz.
import { adminClient } from "./http.ts";
import { captureError } from "./sentry.ts";

const seen = new Set<string>();

export async function providerAlert(provider: string, res: Response) {
  if (res.status !== 401 && res.status !== 403) return;
  // Aynı fonksiyon örneğinde tekrar tekrar yazma.
  const key = `${provider}:${new Date().toISOString().slice(0, 10)}`;
  if (seen.has(key)) return;
  seen.add(key);
  captureError(new Error(`Sağlayıcı erişimi reddedildi: ${provider} ${res.status}`), `provider:${provider}`);
  try {
    await adminClient().rpc("record_provider_failure", { p_provider: provider, p_status: res.status });
  } catch (e) {
    console.warn("provider_alerts kaydedilemedi", e);
  }
}
