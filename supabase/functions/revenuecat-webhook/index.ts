// RevenueCat webhook'u: abonelik olaylarına göre memberships tablosunu ve destekçi rozetini günceller; tek seferlik
// öne çıkarma satın alımlarında (momenta_promo_7d / 14d / 30d) üreticinin onaylı başvurusunu yayına alır.
// JWT'siz çağrılır; RevenueCat panelinde girilen Authorization başlığı REVENUECAT_WEBHOOK_AUTH ile aynı olmalı.
// Uygulama RevenueCat'e kullanıcıyı Supabase kimliğiyle tanıtır (app_user_id = profiles.id).

import { adminClient, json } from "../_shared/http.ts";
import { withLang, L } from "../_shared/i18n.ts";

const ENTITLEMENT_COLUMN: Record<string, "creator_until" | "supporter_until"> = {
  creator: "creator_until",
  supporter: "supporter_until",
};

/** Erişimi başlatan / sürdüren olaylar. */
const GRANT = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "UNCANCELLATION",
  "NON_RENEWING_PURCHASE",
  "PRODUCT_CHANGE",
  "SUBSCRIPTION_EXTENDED",
  "TEMPORARY_ENTITLEMENT_GRANT",
  "REFUND_REVERSED",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface RcEvent {
  id: string;
  type: string;
  app_user_id?: string;
  original_app_user_id?: string;
  aliases?: string[];
  entitlement_ids?: string[] | null;
  expiration_at_ms?: number | null;
  cancel_reason?: string;
  environment?: string;
  product_id?: string;
  transaction_id?: string;
}

const PROMO_PRODUCT = /^momenta_promo_(7|14|30)d$/;

/** Ürün entitlement'a bağlanmamışsa (olayda entitlement_ids boş) ürün kimliğinden eşleştir. */
const PRODUCT_COLUMN: Record<string, "creator_until" | "supporter_until"> = {
  momenta_creator_monthly: "creator_until",
  momenta_supporter_monthly: "supporter_until",
};

Deno.serve(withLang(async (req) => {
  const expected = Deno.env.get("REVENUECAT_WEBHOOK_AUTH");
  if (!expected) return json({ error: L("Webhook yapılandırılmadı", "Webhook isn't configured") }, 503);
  if (!safeEqual(req.headers.get("authorization") ?? "", expected)) return json({ error: L("Yetkisiz", "Unauthorized") }, 401);

  let event: RcEvent;
  try {
    ({ event } = await req.json());
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  if (!event?.id || !event.type) return json({ error: L("Geçersiz olay", "Invalid event") }, 400);
  if (event.type === "TEST") return json({ ok: true });

  const db = adminClient();
  // Aynı olay ikinci kez gelirse işleme.
  const { error: dupErr } = await db.from("revenuecat_events").insert({ id: event.id });
  if (dupErr) return json({ ok: true, duplicate: true });

  const userId = [event.app_user_id, event.original_app_user_id, ...(event.aliases ?? [])].find(
    (x): x is string => typeof x === "string" && UUID_RE.test(x),
  );
  if (!userId) {
    console.warn("RevenueCat: Supabase kullanıcısı bulunamadı", event.type, event.app_user_id);
    return json({ ok: true, skipped: "kullanıcı yok" });
  }

  // Öne çıkarma (tüketilebilir ürün): satın alma başvuruyu başlatır, iade durdurur.
  const promo = PROMO_PRODUCT.exec(event.product_id ?? "");
  if (promo) {
    const ref = event.transaction_id ?? event.id;
    const refund = event.type === "CANCELLATION" && event.cancel_reason === "CUSTOMER_SUPPORT";
    if (event.type !== "NON_RENEWING_PURCHASE" && !refund) return json({ ok: true, skipped: event.type });
    const { data, error } = refund
      ? await db.rpc("refund_paid_promo", { p_ref: ref })
      : await db.rpc("activate_paid_promo", { p_user: userId, p_days: Number(promo[1]), p_ref: ref });
    if (error) {
      console.error(error);
      await db.from("revenuecat_events").delete().eq("id", event.id);
      return json({ error: L("Kaydedilemedi", "Couldn't save") }, 500);
    }
    console.log(`RevenueCat öne çıkarma ${event.type} (${event.environment}) → ${userId}: ${refund ? "iade" : data}`);
    return json({ ok: true });
  }

  const fromEntitlements = (event.entitlement_ids ?? []).map((e) => ENTITLEMENT_COLUMN[e]).filter(Boolean);
  const fromProduct = PRODUCT_COLUMN[event.product_id ?? ""];
  const columns = fromEntitlements.length ? fromEntitlements : fromProduct ? [fromProduct] : [];
  if (columns.length === 0) return json({ ok: true, skipped: "ilgili hak yok" });

  let until: string | null = null;
  if (GRANT.has(event.type)) {
    // Süresiz (tek seferlik) satın almada bitiş yok: uzak bir tarih.
    until = new Date(event.expiration_at_ms ?? Date.now() + 100 * 365 * 86400_000).toISOString();
  } else if (event.type === "EXPIRATION" || (event.type === "CANCELLATION" && event.cancel_reason === "CUSTOMER_SUPPORT")) {
    // Süre doldu ya da para iadesi: erişim biter. Normal iptalde süre sonuna kadar devam eder (EXPIRATION gelir).
    until = new Date().toISOString();
  } else {
    return json({ ok: true, skipped: event.type });
  }

  const row: Record<string, unknown> = { user_id: userId, updated_at: new Date().toISOString() };
  for (const c of columns) row[c] = until;
  const { error } = await db.from("memberships").upsert(row, { onConflict: "user_id" });
  if (error) {
    console.error(error);
    // Tekrar denensin diye olay kaydını geri al.
    await db.from("revenuecat_events").delete().eq("id", event.id);
    return json({ error: L("Kaydedilemedi", "Couldn't save") }, 500);
  }
  if (columns.includes("supporter_until")) {
    await db.from("profiles").update({ is_supporter: Date.parse(until) > Date.now() }).eq("id", userId);
  }
  console.log(`RevenueCat ${event.type} (${event.environment}) → ${userId}: ${columns.join(",")} = ${until}`);
  return json({ ok: true });
}));
