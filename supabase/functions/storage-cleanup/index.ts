// Gece temizliği (pg_cron, 03:30): hiçbir kayıtta kullanılmayan yüklemeleri (silinen meme / eser / liste kapağı /
// reklam görseli) depodan siler. Önce yöneticinin kapattığı ve 30 günlük itiraz süresi dolan hesapları siler. Hangi dosyaların sahipsiz olduğuna veritabanı karar verir (orphan_storage_objects).

import { adminClient, internalOnly, json } from "../_shared/http.ts";
import { deleteUserCompletely } from "../_shared/delete-user.ts";
import { withLang, L } from "../_shared/i18n.ts";

Deno.serve(withLang(async (req) => {
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;

  const { data: expired, error: expErr } = await db.rpc("expired_closures");
  if (expErr) console.error("Kapalı hesaplar alınamadı:", expErr);
  let closed = 0;
  for (const id of (expired as string[] | null) ?? []) {
    try {
      await deleteUserCompletely(db, id);
      closed++;
    } catch (e) {
      console.error("Kapalı hesap silinemedi:", e);
    }
  }

  const { data, error } = await db.rpc("orphan_storage_objects", { p_limit: 1000 });
  if (error) {
    console.error(error);
    return json({ error: L("Liste alınamadı", "Couldn't get the list") }, 500);
  }
  const rows = (data as { bucket_id: string; name: string }[]) ?? [];
  const byBucket = new Map<string, string[]>();
  for (const r of rows) byBucket.set(r.bucket_id, [...(byBucket.get(r.bucket_id) ?? []), r.name]);

  let removed = 0;
  const failed: string[] = [];
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += 100) {
      const chunk = names.slice(i, i + 100);
      const { error: rmErr } = await db.storage.from(bucket).remove(chunk);
      if (rmErr) failed.push(`${bucket}: ${rmErr.message}`);
      else removed += chunk.length;
    }
  }
  console.log(`storage-cleanup: ${removed} dosya, ${closed} kapalı hesap silindi`, failed);
  return json({ removed, failed, closed });
}));
