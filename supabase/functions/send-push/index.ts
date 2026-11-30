// Bekleyen bildirimleri Expo Push servisi üzerinden cihazlara gönderir.
// Veritabanındaki notify() tetikleyicisi tarafından pg_net ile dürtülür. Gövdeye güvenmez; yalnızca
// notifications tablosundaki gönderilmemiş kayıtları işler, bu yüzden JWT'siz çağrılabilir.

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { withLang } from "../_shared/i18n.ts";

const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
const BATCH = 100; // Expo tek istekte en fazla 100 mesaj kabul ediyor.

interface Pending {
  id: string;
  user_id: string;
  title: string;
  body: string;
  url: string | null;
  kind: string;
}

Deno.serve(withLang(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;

  // Gönderilmemişleri al ve hemen işaretle (aynı anda gelen iki çağrı aynı bildirimi iki kez göndermesin).
  const { data: pending, error } = await db
    .from("notifications")
    .select("id, user_id, title, body, url, kind")
    .is("sent_at", null)
    .order("created_at")
    .limit(200);
  if (error) return json({ error: error.message }, 500);
  if (!pending?.length) return json({ sent: 0 });

  const ids = pending.map((p) => p.id);
  await db.from("notifications").update({ sent_at: new Date().toISOString() }).in("id", ids).is("sent_at", null);

  const userIds = [...new Set(pending.map((p) => p.user_id))];
  // Bildirim ayarları: kişinin kapattığı türler push edilmez (uygulamadaki listede yine görünür).
  const { data: prefs } = await db.from("profiles").select("id, muted_push").in("id", userIds);
  const muted = new Map((prefs ?? []).map((r) => [r.id as string, new Set((r.muted_push as string[] | null) ?? [])]));
  const { data: tokens } = await db.from("push_tokens").select("token, user_id").in("user_id", userIds);
  const tokensByUser = new Map<string, string[]>();
  for (const t of tokens ?? []) tokensByUser.set(t.user_id, [...(tokensByUser.get(t.user_id) ?? []), t.token]);

  // Okunmamış bildirim sayısı → uygulama simgesindeki rozet.
  const badges = new Map<string, number>();
  for (const u of userIds) {
    const { count } = await db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", u)
      .is("read_at", null);
    badges.set(u, count ?? 0);
  }

  const CHANNEL: Record<string, string> = { message: "messages", recommendation: "messages", group: "messages", voice: "calls" };
  const messages = (pending as Pending[]).filter((p) => !muted.get(p.user_id)?.has(p.kind)).flatMap((p) =>
    (tokensByUser.get(p.user_id) ?? []).map((to) => ({
      to,
      title: p.title,
      body: p.body,
      sound: "default",
      badge: badges.get(p.user_id) ?? 1,
      data: { url: p.url, kind: p.kind, notificationId: p.id },
      // Android: mesajlar ve sesli aramalar yüksek öncelikli kanaldan (istemcide push.ts tanımlar).
      channelId: CHANNEL[p.kind] ?? "default",
      priority: CHANNEL[p.kind] ? "high" : "default",
      // Sohbet mesajları aynı konuşmada üst üste binsin.
      ...(p.kind === "message" && p.url ? { threadId: p.url } : {}),
    })),
  );

  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += BATCH) {
    const chunk = messages.slice(i, i + BATCH);
    const res = await fetch(EXPO_PUSH, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      console.error("Expo push hatası:", res.status, await res.text());
      continue;
    }
    const { data } = (await res.json()) as {
      data: { status: "ok" | "error"; details?: { error?: string } }[];
    };
    data.forEach((r, j) => {
      if (r.status === "ok") sent++;
      // Uygulama silinmiş / izin kaldırılmış cihazların anahtarlarını temizle.
      else if (r.details?.error === "DeviceNotRegistered") dead.push(chunk[j].to);
    });
  }
  if (dead.length) await db.from("push_tokens").delete().in("token", dead);

  return json({ notifications: pending.length, sent, removedTokens: dead.length });
}));
