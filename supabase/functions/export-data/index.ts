// "Verilerimi indir" (KVKK m.11 / GDPR m.15, 20): kullanıcının kendi verilerinin makinece okunabilir (JSON) kopyası.
// Yalnızca kişinin kendi oluşturduğu / kendisiyle ilgili kayıtlar; erişim anahtarları, cihaz bildirim jetonları,
// önbellekler ve iç sayaçlar dahil edilmez. Başkalarının mesajları değil, yalnızca kişinin gönderdikleri.

import { adminClient, cors, getUserId, json, rateLimited } from "../_shared/http.ts";
import { L, withLang } from "../_shared/i18n.ts";

// [tablo, sahiplik sütunu, isteğe bağlı select]
const TABLES: [string, string, string?][] = [
  ["user_library", "user_id", "*, media:media_items(title, type, year)"],
  ["user_genres", "user_id"],
  ["not_suggested", "user_id", "*, media:media_items(title, type)"],
  ["reviews", "user_id", "*, media:media_items(title, type)"],
  ["review_replies", "user_id"],
  ["review_likes", "user_id"],
  ["lists", "user_id", "*, items:list_items(media_id, position, note)"],
  ["list_likes", "user_id"],
  ["list_ratings", "user_id"],
  ["list_shares", "user_id"],
  ["memes", "user_id"],
  ["meme_likes", "user_id"],
  ["meme_stars", "user_id"],
  ["creations", "user_id"],
  ["creation_updates", "user_id"],
  ["creation_likes", "user_id"],
  ["comments", "user_id"],
  ["comment_likes", "user_id"],
  ["posts", "user_id"],
  ["polls", "user_id"],
  ["poll_votes", "user_id", "*, media:media_items(title, type)"],
  ["post_likes", "user_id"],
  ["library_likes", "user_id"],
  ["reposts", "user_id"],
  ["follows", "follower_id"],
  ["follow_requests", "requester_id"],
  ["person_follows", "user_id"],
  ["concerts", "user_id"],
  ["blocks", "blocker_id"],
  ["mutes", "muter_id"],
  ["recommendations", "from_user"],
  ["recommendation_messages", "sender_id"],
  ["conversation_clears", "user_id"],
  ["message_reactions", "user_id"],
  ["message_mutes", "user_id"],
  ["account_closures", "user_id"],
  ["chat_groups", "created_by"],
  ["chat_group_members", "user_id"],
  ["chat_group_messages", "sender_id"],
  ["group_invites", "created_by"],
  ["group_events", "created_by"],
  ["group_event_rsvps", "user_id"],
  ["notifications", "user_id"],
  ["feedback", "user_id"],
  ["reports", "reporter_id"],
  ["moderation_appeals", "user_id"],
  ["memberships", "user_id"],
  ["promo_credits", "user_id"],
  ["sponsored_placements", "created_by"],
  ["linked_accounts", "user_id"],
];

// Gizli / teknik alanlar dışarı verilmez.
const SECRET = /token|secret|password|api_key|refresh|access_key/i;

function scrub(rows: Record<string, unknown>[]) {
  return rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !SECRET.test(k))));
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: L("Yalnızca POST", "POST only") }, 405);

  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş yapmalısın", "You need to sign in") }, 401);
  const limited = await rateLimited(db, userId, "export-data", 3, 3600);
  if (limited) return limited;

  const { data: auth } = await db.auth.admin.getUserById(userId);
  const { data: profile } = await db.from("profiles").select("*").eq("id", userId).maybeSingle();

  const data: Record<string, unknown> = {};
  for (const [table, col, select] of TABLES) {
    const out: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data: rows, error } = await db.from(table).select(select ?? "*").eq(col, userId).range(from, from + 999);
      if (error) {
        console.error(table, error.message);
        break;
      }
      out.push(...(rows as unknown as Record<string, unknown>[]));
      if (!rows || rows.length < 1000) break;
    }
    if (out.length) data[table] = scrub(out);
  }

  return json({
    exportedAt: new Date().toISOString(),
    format: "momenta-export/1",
    account: {
      id: userId,
      email: auth?.user?.email ?? null,
      createdAt: auth?.user?.created_at ?? null,
      lastSignInAt: auth?.user?.last_sign_in_at ?? null,
    },
    profile: profile ? scrub([profile])[0] : null,
    followers: (await db.from("follows").select("follower_id, created_at").eq("following_id", userId)).data ?? [],
    followRequestsReceived:
      (await db.from("follow_requests").select("requester_id, created_at").eq("target_id", userId)).data ?? [],
    data,
  });
}));
