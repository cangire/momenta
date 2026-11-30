// Takip edilen kişilerin yeni eserlerini tarar ve takipçilere bildirim yazar.
// pg_cron her sabah çağırır (JWT'siz). Gövdeye güvenmez; bir kişi 20 saatte bir taranır,
// bu yüzden dışarıdan tekrar tekrar çağrılması yalnızca boş bir tur demektir.
//
// "Yeni" = daha önce görülmemiş ve bu yıl ya da sonrasında çıkan eser. Bir kişi ilk kez
// tarandığında eserleri yalnızca kaydedilir (eski eserler için bildirim gitmez).

import { adminClient, internalOnly, json, pokeSendPush } from "../_shared/http.ts";
import { loadPerson, type PersonWork } from "../_shared/person-works.ts";
import { withLang, localesOf, pick, type Lang } from "../_shared/i18n.ts";

const RECHECK_MS = 20 * 60 * 60 * 1000;
/** Fonksiyonun duvar saati sınırına takılmamak için tur bütçesi. */
const BUDGET_MS = 90_000;
const CONCURRENCY = 4;
/** Bir kişi için bir turda en fazla bu kadar bildirim. */
const MAX_PER_PERSON = 3;
/** Sık değişen, "yeni eser" sayılmayan gruplar. */
const SKIP_GROUPS = new Set(["Popüler şarkılar", "En çok atıf alan yayınlar"]);

function noun(w: PersonWork, l: Lang): string {
  if (l === "en") {
    switch (w.type) {
      case "music":
        return w.genres[0] === "Single" ? "single" : w.genres[0] === "EP" ? "EP" : "album";
      case "podcast":
        return "podcast";
      case "movie":
        return "movie";
      case "tv":
        return "series";
      case "anime":
        return "anime";
      case "game":
        return "game";
      case "book":
        return "book";
      default:
        return "release";
    }
  }
  switch (w.type) {
    case "music":
      return w.genres[0] === "Single" ? "single" : w.genres[0] === "EP" ? "EP" : "albüm";
    case "podcast":
      return "podcast";
    case "movie":
      return "film";
    case "tv":
      return "dizi";
    case "anime":
      return "anime";
    case "game":
      return "oyun";
    case "book":
      return "kitap";
    default:
      return "yayın";
  }
}

Deno.serve(withLang(async (req) => {
  const started = Date.now();
  const db = adminClient();
  const denied = await internalOnly(req, db);
  if (denied) return denied;
  const thisYear = new Date().getUTCFullYear();

  const { data: follows, error } = await db.from("person_follows").select("person_id, user_id, name");
  if (error) return json({ error: error.message }, 500);
  const followers = new Map<string, { users: string[]; name: string }>();
  for (const f of follows ?? []) {
    const e = followers.get(f.person_id) ?? { users: [], name: f.name };
    e.users.push(f.user_id);
    followers.set(f.person_id, e);
  }
  if (followers.size === 0) return json({ checked: 0 });

  const { data: watch } = await db
    .from("person_watch")
    .select("person_id, seen, checked_at")
    .in("person_id", [...followers.keys()]);
  const watchById = new Map((watch ?? []).map((w) => [w.person_id, w]));

  // En uzun süredir taranmayanlar önce.
  const due = [...followers.keys()]
    .filter((id) => {
      const at = watchById.get(id)?.checked_at;
      return !at || Date.now() - Date.parse(at) > RECHECK_MS;
    })
    .sort((a, b) => (watchById.get(a)?.checked_at ?? "").localeCompare(watchById.get(b)?.checked_at ?? ""));

  let checked = 0;
  let notified = 0;
  const failed: string[] = [];

  async function check(personId: string) {
    const person = await loadPerson(db, personId);
    if (!person) return;
    const works = person.groups.filter((g) => !SKIP_GROUPS.has(g.title)).flatMap((g) => g.items);
    const prev = watchById.get(personId);
    const seen = new Set<string>(prev?.seen ?? []);

    if (prev) {
      const fresh = [
        ...new Map(
          works.filter((w) => !seen.has(w.id) && w.year !== null && w.year >= thisYear).map((w) => [w.id, w]),
        ).values(),
      ].slice(0, MAX_PER_PERSON);
      const f = followers.get(personId)!;
      const langs = fresh.length ? await localesOf(db, f.users) : new Map<string, Lang>();
      const rows = fresh.flatMap((w) =>
        f.users.map((user_id) => {
          const l = langs.get(user_id) ?? "tr";
          const when = w.year && w.year > thisYear ? ` (${w.year})` : "";
          return {
          user_id,
          actor_id: null,
          kind: "release",
          title: person.name,
          body: pick(l, `Yeni ${noun(w, l)}: ${w.title}${when}`, `New ${noun(w, l)}: ${w.title}${when}`).slice(0, 180),
          url: `/media/${w.id}`,
          };
        }),
      );
      if (rows.length) {
        const { error: insErr } = await db.from("notifications").insert(rows);
        if (insErr) throw insErr;
        notified += rows.length;
      }
    }

    for (const w of works) seen.add(w.id);
    const { error: upErr } = await db
      .from("person_watch")
      .upsert({ person_id: personId, seen: [...seen], checked_at: new Date().toISOString() });
    if (upErr) throw upErr;
    checked++;
  }

  // Küçük bir iş havuzu: aynı anda CONCURRENCY kişi, bütçe dolunca dur.
  const queue = [...due];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length && Date.now() - started < BUDGET_MS) {
        const id = queue.shift()!;
        try {
          await check(id);
        } catch (e) {
          console.warn(`Kişi taranamadı (${id}):`, e);
          failed.push(id);
        }
      }
    }),
  );

  // Push gönderimini dürt (send-push yayında değilse sessizce geç; bildirimler uygulama içinde de görünür).
  if (notified > 0) {
    await pokeSendPush(db);
  }

  return json({ due: due.length, checked, notified, failed, remaining: queue.length });
}));
