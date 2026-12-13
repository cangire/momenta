/**
 * Token'daki en son kimlik doğrulama zamanı (saniye; JWT `amr` listesindeki en büyük `timestamp`). Token yenilense
 * de bu zaman değişmez, yani "kullanıcı en son ne zaman giriş yaptı" sorusunun cevabıdır. İmza burada doğrulanmaz;
 * önce `getUserId` ile doğrulanmış bir token verilmeli.
 */
export function lastAuthAt(token: string): number | null {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(part + "=".repeat((4 - (part.length % 4)) % 4)));
    const times = (payload.amr ?? []).map((a: { timestamp?: number }) => Number(a.timestamp) || 0);
    return times.length ? Math.max(...times) : null;
  } catch {
    return null;
  }
}
