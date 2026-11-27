// OpenXBL (xbl.io) istemcisi. Microsoft'un Xbox verisi için herkese açık bir API'si yok; OpenXBL,
// kullanıcının kendi Microsoft hesabıyla giriş yapıp verisini paylaşmasını sağlayan aracı bir servis.
// Microsoft şifresi bize hiç gelmez; OpenXBL kullanıcı başına bir anahtar (appKey) verir.

const BASE = "https://xbl.io";

export function publicKey(): string {
  const key = Deno.env.get("OPENXBL_PUBLIC_KEY");
  if (!key) throw new Error("OPENXBL_PUBLIC_KEY tanımlı değil");
  return key;
}

export const authUrl = () => `${BASE}/app/auth/${publicKey()}`;

export interface XboxClaim {
  appKey: string;
  xuid: string;
  gamertag: string;
  avatar?: string | null;
}

/** Dönüşteki ?code= değerini kullanıcının anahtarına çevirir. */
export async function claim(code: string): Promise<XboxClaim> {
  const res = await fetch(`${BASE}/app/claim`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ code, app_key: publicKey() }),
  });
  if (!res.ok) throw new Error(`OpenXBL claim hatası: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const d = (await res.json()) as Partial<XboxClaim>;
  if (!d.appKey || !d.xuid) throw new Error("OpenXBL claim yanıtı eksik");
  return { appKey: d.appKey, xuid: d.xuid, gamertag: d.gamertag ?? d.xuid, avatar: d.avatar ?? null };
}

export interface XboxTitle {
  titleId: string;
  name: string;
  imageUrl: string | null;
  lastPlayed: string | null;
  /** Başarım ilerlemesi (0-100), varsa. */
  progress: number | null;
}

/** Kullanıcının oynadığı oyunlar (title history). Yanıt alanları belgelenmediği için savunmacı okunur. */
function apiHeaders(key: string, keyType: "app" | "personal"): Record<string, string> {
  return {
    Accept: "application/json",
    // Xbox, yerel ayarı geçersiz görürse ("*" vb.) boş liste döndürüyor; açıkça belirt.
    "Accept-Language": "en-US",
    "X-Authorization": key,
    // Uygulama girişinden gelen anahtarlar "uygulama sözleşmesi" ile çağrılır.
    ...(keyType === "app" ? { "X-Contract": "100" } : {}),
  };
}

/** Anahtarın sahibini (xuid, gamertag, avatar) döner; anahtar geçersizse hata. */
export async function account(key: string, keyType: "app" | "personal") {
  const res = await fetch(`${BASE}/api/v2/account`, { headers: apiHeaders(key, keyType) });
  if (!res.ok) throw new Error(`OpenXBL hesap hatası: ${res.status}`);
  // deno-lint-ignore no-explicit-any
  const d = (await res.json()) as any;
  const user = d?.content?.profileUsers?.[0] ?? d?.profileUsers?.[0];
  if (!user) throw new Error("OpenXBL hesap bilgisi yok");
  const setting = (id: string) => user.settings?.find((s: { id: string }) => s.id === id)?.value ?? null;
  return {
    xuid: String(user.id),
    gamertag: (setting("Gamertag") as string | null) ?? String(user.id),
    avatar: setting("GameDisplayPicRaw") as string | null,
  };
}

export async function titleHistory(appKey: string, keyType: "app" | "personal" = "app"): Promise<XboxTitle[]> {
  const res = await fetch(`${BASE}/api/v2/player/titleHistory`, { headers: apiHeaders(appKey, keyType) });
  if (!res.ok) throw new Error(`OpenXBL titleHistory hatası: ${res.status} ${(await res.text()).slice(0, 200)}`);
  // deno-lint-ignore no-explicit-any
  const d = (await res.json()) as any;
  // deno-lint-ignore no-explicit-any
  const titles: any[] = d?.titles ?? d?.content?.titles ?? [];
  return titles
    // Yalnızca oyunlar (uygulamalar: Netflix, YouTube vb. değil).
    .filter((t) => (t.type ?? "Game") === "Game")
    .map((t) => ({
      titleId: String(t.titleId),
      name: String(t.name ?? ""),
      imageUrl: t.displayImage || null,
      lastPlayed: t.titleHistory?.lastTimePlayed ?? null,
      progress: typeof t.achievement?.progressPercentage === "number" ? t.achievement.progressPercentage : null,
    }))
    .filter((t) => t.name);
}
