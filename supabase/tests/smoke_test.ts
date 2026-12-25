// Kritik akışlar için canlı veritabanına karşı salt-okuma testleri (oturumsuz ziyaretçi = anon anahtarı).
// Çalıştır: SUPABASE_URL=… SUPABASE_ANON_KEY=… deno test --config supabase/tests/deno.json --allow-env --allow-net supabase/tests/
// İsteğe bağlı PRIVATE_LIST_ID: gizli bir listenin paylaşım önizlemesinde görünmediğini doğrular.
// Hiçbir şey yazmaz; ortam değişkenleri yoksa testler atlanır.
import { assert, assertEquals } from "jsr:@std/assert@1";

const URL_ = Deno.env.get("SUPABASE_URL");
const KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ignore = !URL_ || !KEY;

const headers = () => ({ apikey: KEY!, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" });

async function rpc(name: string, args: Record<string, unknown>) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers: headers(), body: JSON.stringify(args) });
  return { status: r.status, body: await r.json().catch(() => null) };
}

async function select(table: string) {
  const r = await fetch(`${URL_}/rest/v1/${table}?select=*&limit=1`, { headers: headers() });
  return { status: r.status, body: await r.json().catch(() => null) };
}

const PRIVATE_TABLES = [
  "chat_group_messages",
  "recommendation_messages",
  "push_tokens",
  "voip_tokens",
  "blocks",
  "reports",
  "moderation_appeals",
  "notifications",
  "concerts",
];

for (const table of PRIVATE_TABLES) {
  Deno.test({
    name: `gizlilik: oturumsuz ziyaretçi ${table} okuyamaz`,
    ignore,
    async fn() {
      const { status, body } = await select(table);
      assert(status >= 400 || (Array.isArray(body) && body.length === 0), `${table}: ${status} ${JSON.stringify(body)}`);
    },
  });
}

Deno.test({
  name: "davet: oturumsuz accept_invite çağrılamaz",
  ignore,
  async fn() {
    const { status } = await rpc("accept_invite", { p_username: "momenta" });
    assert(status === 401 || status === 403 || status === 404, `beklenmeyen ${status}`);
  },
});

Deno.test({
  name: "paylaşım: bilinmeyen kayıtlar boş döner",
  ignore,
  async fn() {
    for (const kind of ["user", "list", "creation", "meme"]) {
      const id = kind === "user" ? "yok_boyle_biri_123" : crypto.randomUUID();
      const { status, body } = await rpc("share_preview", { p_kind: kind, p_id: id });
      assertEquals(status, 200);
      assertEquals(body, null, kind);
    }
  },
});

Deno.test({
  name: "paylaşım: gizli liste önizlemede görünmez",
  ignore: ignore || !Deno.env.get("PRIVATE_LIST_ID"),
  async fn() {
    const { body } = await rpc("share_preview", { p_kind: "list", p_id: Deno.env.get("PRIVATE_LIST_ID") });
    assertEquals(body, null);
  },
});

Deno.test({
  name: "keşif: herkese açık profiller okunabilir, e-posta sütunu yok",
  ignore,
  async fn() {
    const { status, body } = await select("profiles");
    assertEquals(status, 200);
    assert(Array.isArray(body));
    if (body.length) assert(!("email" in body[0]), "profilde e-posta olmamalı");
  },
});
