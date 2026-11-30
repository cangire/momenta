// Sesli sohbet (LiveKit): odaya giriş anahtarı, odadakiler ve davet bildirimi.
// - Grup odası ("group:<id>"): yalnızca grup üyeleri.
// - Birebir oda ("dm:<a>_<b>"): iki kişi arasında öneri sohbeti ya da takip ilişkisi olmalı; engellenmiş olmamalı.
// Oda boşken ilk giren olursa diğerlerine bildirim gider ("… sesli sohbet başlattı" / "… seni çağırıyor").
// Gizli değerler: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.

import { sendVoipCall } from "../_shared/apns.ts";
import { adminClient, cors, getUserId, json, pokeSendPush, rateLimited } from "../_shared/http.ts";
import { withLang, L, localesOf, pick } from "../_shared/i18n.ts";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const TOKEN_TTL_S = 2 * 60 * 60;

const b64url = (data: Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** LiveKit erişim anahtarı (HS256 JWT). */
async function signToken(payload: Record<string, unknown>): Promise<string> {
  const secret = Deno.env.get("LIVEKIT_API_SECRET")!;
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: Deno.env.get("LIVEKIT_API_KEY")!, ...payload }));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

const httpUrl = () =>
  Deno.env.get("LIVEKIT_URL")!.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/$/, "");

/** Odadaki katılımcılar (sunucu API'si). Oda yoksa boş. */
async function listParticipants(room: string): Promise<{ identity: string; name: string }[]> {
  const now = Math.floor(Date.now() / 1000);
  const admin = await signToken({ nbf: now, exp: now + 60, video: { roomAdmin: true, roomList: true, room } });
  const res = await fetch(`${httpUrl()}/twirp/livekit.RoomService/ListParticipants`, {
    method: "POST",
    headers: { Authorization: `Bearer ${admin}`, "Content-Type": "application/json" },
    body: JSON.stringify({ room }),
  });
  if (res.status === 404) return []; // oda henüz yok
  if (!res.ok) throw new Error(`LiveKit ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { participants?: { identity: string; name?: string }[] };
  return (data.participants ?? []).map((p) => ({ identity: p.identity, name: p.name ?? "" }));
}

Deno.serve(withLang(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const db = adminClient();
  const userId = await getUserId(req, db);
  if (!userId) return json({ error: L("Giriş gerekli", "Sign-in required") }, 401);
  if (!Deno.env.get("LIVEKIT_URL") || !Deno.env.get("LIVEKIT_API_KEY") || !Deno.env.get("LIVEKIT_API_SECRET"))
    return json({ error: L("Sesli sohbet henüz yapılandırılmadı", "Voice chat isn't set up yet") }, 503);

  let input: { action?: string; kind?: string; id?: string };
  try {
    input = await req.json();
  } catch {
    return json({ error: L("Geçersiz istek", "Invalid request") }, 400);
  }
  const action = ["status", "leave", "history"].includes(String(input.action)) ? String(input.action) : "join";
  const kind = input.kind === "dm" ? "dm" : "group";
  const id = String(input.id ?? "");
  if (!UUID_RE.test(id)) return json({ error: L("Geçersiz oda", "Invalid room") }, 400);
  const limited = await rateLimited(db, userId, "voice", 60, 600);
  if (limited) return limited;

  // Yetki ve oda adı
  let room: string;
  let notifyIds: string[] = [];
  let title = "";
  if (kind === "group") {
    const { data: members } = await db.from("chat_group_members").select("user_id").eq("group_id", id);
    const ids = (members ?? []).map((m) => m.user_id as string);
    if (!ids.includes(userId)) return json({ error: L("Bu grubun üyesi değilsin", "You're not a member of this group") }, 403);
    const { data: g } = await db.from("chat_groups").select("name").eq("id", id).maybeSingle();
    room = `group:${id}`;
    notifyIds = ids.filter((u) => u !== userId);
    title = g?.name ?? "Grup";
  } else {
    if (id === userId) return json({ error: L("Kendinle sesli sohbet olmaz", "You can't start a voice chat with yourself") }, 400);
    const { data: blocked } = await db.rpc("is_blocked_between", { a: userId, b: id });
    if (blocked === true) return json({ error: L("Bu kişiyle sesli sohbet yapamazsın", "You can't start a voice chat with this person") }, 403);
    const [{ count: recs }, { count: fol }] = await Promise.all([
      db
        .from("recommendations")
        .select("id", { count: "exact", head: true })
        .or(`and(from_user.eq.${userId},to_user.eq.${id}),and(from_user.eq.${id},to_user.eq.${userId})`),
      db
        .from("follows")
        .select("follower_id", { count: "exact", head: true })
        .or(`and(follower_id.eq.${userId},following_id.eq.${id}),and(follower_id.eq.${id},following_id.eq.${userId})`),
    ]);
    if (!recs && !fol)
      return json({ error: L("Sesli sohbet için birbirinizi takip etmeli ya da sohbetiniz olmalı", "To voice chat, you need to follow each other or have a conversation") }, 403);
    room = `dm:${[userId, id].sort().join("_")}`;
    notifyIds = [id];
  }

  // Arama geçmişi: bu oda için son 15 arama (kim aradı, cevaplandı mı, süre).
  if (action === "history") {
    const { data: calls } = await db
      .from("voice_calls")
      .select("id, caller_id, started_at, answered_at, ended_at")
      .eq("room", room)
      .order("started_at", { ascending: false })
      .limit(15);
    const callerIds = [...new Set((calls ?? []).map((c) => c.caller_id as string))];
    const { data: callers } = callerIds.length
      ? await db.from("profiles").select("id, username, display_name").in("id", callerIds)
      : { data: [] };
    const nameOf = new Map((callers ?? []).map((c) => [c.id as string, (c.display_name ?? c.username) as string]));
    return json({
      calls: (calls ?? []).map((c) => ({
        id: c.id,
        callerId: c.caller_id,
        callerName: nameOf.get(c.caller_id as string) ?? L("Biri", "Someone"),
        startedAt: c.started_at,
        answeredAt: c.answered_at,
        endedAt: c.ended_at,
      })),
    });
  }

  let livekitError: string | null = null;
  const participants = await listParticipants(room).catch((e) => {
    livekitError = String(e);
    console.warn("LiveKit katılımcı listesi alınamadı:", e);
    return [] as { identity: string; name: string }[];
  });
  const { data: profiles } = await db
    .from("profiles")
    .select("id, username, display_name, avatar_url")
    .in("id", [userId, ...participants.map((p) => p.identity).filter((x) => UUID_RE.test(x))]);
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const people = participants.map((p) => {
    const pr = byId.get(p.identity);
    return {
      id: p.identity,
      name: (pr?.display_name as string | null) ?? (pr?.username as string | null) ?? p.name,
      avatarUrl: (pr?.avatar_url as string | null) ?? null,
    };
  });
  if (action === "status") return json({ room, participants: people, ...(livekitError ? { warning: livekitError } : {}) });

  // Odadan çıkış: başka kimse kalmadıysa arama biter; birebirde cevaplanmadan bittiyse "cevapsız arama" bildirimi.
  if (action === "leave") {
    const others = participants.filter((p) => p.identity !== userId);
    if (others.length === 0 && !livekitError) {
      const { data: open } = await db
        .from("voice_calls")
        .select("id, caller_id, callee_id, kind, answered_at")
        .eq("room", room)
        .is("ended_at", null)
        .gt("started_at", new Date(Date.now() - 6 * 3600_000).toISOString())
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (open) {
        await db.from("voice_calls").update({ ended_at: new Date().toISOString() }).eq("id", open.id);
        if (open.kind === "dm" && !open.answered_at && open.callee_id && open.caller_id === userId) {
          const { data: me } = await db.from("profiles").select("display_name, username").eq("id", userId).maybeSingle();
          const calleeLang = (await localesOf(db, [open.callee_id as string])).get(open.callee_id as string) ?? "tr";
          await db.from("notifications").insert({
            user_id: open.callee_id,
            actor_id: userId,
            kind: "voice",
            title: pick(
              calleeLang,
              `Cevapsız arama: ${me?.display_name ?? me?.username ?? "Biri"}`,
              `Missed call: ${me?.display_name ?? me?.username ?? "Someone"}`,
            ),
            body: pick(calleeLang, "Geri aramak için dokun.", "Tap to call back."),
            url: `/voice?kind=dm&id=${userId}`,
          });
          await pokeSendPush(db);
        }
      }
    }
    return json({ ok: true });
  }

  const me = byId.get(userId);
  const myNameRaw = (me?.display_name as string | null) ?? (me?.username as string | null) ?? null;
  const myName = myNameRaw ?? L("Biri", "Someone");
  const now = Math.floor(Date.now() / 1000);
  const token = await signToken({
    sub: userId,
    name: myName,
    nbf: now - 10,
    exp: now + TOKEN_TTL_S,
    metadata: JSON.stringify({ avatarUrl: me?.avatar_url ?? null }),
    // Yalnızca ses: görüntü ve ekran paylaşımı yok.
    video: {
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      canPublishSources: ["microphone"],
    },
  });

  // Arama geçmişi: oda boşken giren aramayı başlatır; başkası varken giren cevaplamış olur.
  {
    const alone = !participants.some((p) => p.identity !== userId);
    if (alone) {
      await db.from("voice_calls").insert({
        room,
        kind,
        group_id: kind === "group" ? id : null,
        caller_id: userId,
        callee_id: kind === "dm" ? id : null,
      });
    } else {
      const { data: open } = await db
        .from("voice_calls")
        .select("id, caller_id")
        .eq("room", room)
        .is("ended_at", null)
        .is("answered_at", null)
        .gt("started_at", new Date(Date.now() - 3 * 3600_000).toISOString())
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (open && open.caller_id !== userId) {
        await db.from("voice_calls").update({ answered_at: new Date().toISOString() }).eq("id", open.id);
      }
    }
  }

  // Oda boşsa: davet bildirimi (kişi başı 10 dakikada en fazla 6).
  const empty = !participants.some((p) => p.identity !== userId);
  if (empty && notifyIds.length > 0 && !(await rateLimited(db, userId, "voice-invite", 6, 600))) {
    const url = `/voice?kind=${kind}&id=${kind === "group" ? id : userId}`;
    // Birebir: iOS'ta telefon araması gibi çalsın (VoIP push + CallKit). Ulaştıysa bildirim ayrıca push edilmez.
    // Sesli aramaları bildirim ayarlarından kapatan kişinin telefonu çalmaz.
    const { data: mutedRows } = await db.from("profiles").select("id").in("id", notifyIds).contains("muted_push", ["voice"]);
    const ringIds = notifyIds.filter((u) => !(mutedRows ?? []).some((r) => r.id === u));
    const rang =
      kind === "dm"
        ? await sendVoipCall(db, ringIds, {
            uuid: crypto.randomUUID(),
            callerName: myName,
            callerId: userId,
            kind: "dm",
            id: userId,
          })
        : 0;
    const langs = await localesOf(db, notifyIds.slice(0, 50));
    const rows = notifyIds.slice(0, 50).map((u) => {
      const l = langs.get(u) ?? "tr";
      const name = myNameRaw ?? pick(l, "Biri", "Someone");
      return {
      ...(rang > 0 ? { sent_at: new Date().toISOString() } : {}),
      user_id: u,
      actor_id: userId,
      kind: "voice",
      title:
        kind === "group"
          ? pick(l, `${title}: sesli sohbet başladı`, `${title}: voice chat started`)
          : pick(l, `${name} seni sesli sohbete çağırıyor`, `${name} is calling you to a voice chat`),
      body:
        kind === "group"
          ? pick(l, `${name} grupta sesli sohbet başlattı. Katılmak için dokun.`, `${name} started a voice chat in the group. Tap to join.`)
          : pick(l, "Katılmak için dokun.", "Tap to join."),
      url,
      };
    });
    const { error } = await db.from("notifications").insert(rows);
    if (!error && rang === 0) await pokeSendPush(db);
  }

  return json({
    url: Deno.env.get("LIVEKIT_URL"),
    token,
    room,
    title: kind === "group" ? title : null,
    participants: people,
  });
}));
