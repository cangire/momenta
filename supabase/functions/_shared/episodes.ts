// Takvim: günlük (ya da çok sık) yayınlanan dizilerde her bölüm takvimi doldurmasın. Sık yayında yalnızca başlangıç,
// ara öncesi son bölüm, aradan dönüş ve sezon finali kalır; haftalık dizilerde bütün bölümler kalır (finale işaretli).

export interface Ep {
  date: string; // YYYY-MM-DD
  season: number | null; // anime (AniList) için null
  episode: number;
}

export type Mark = "start" | "daily" | "normal" | "before_break" | "return" | "finale";
export interface MarkedEp extends Ep {
  mark: Mark;
  /** Yalnızca ilk olayda: yayın sıklığı ("haftalık", "günlük"…). */
  cadence?: string;
}

const DAY = 86_400_000;
const gapDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Ardışık bölümler arası ortanca gün farkı ≤ 3 ise "sık yayın". */
export function isFrequent(eps: Ep[]): boolean {
  if (eps.length < 4) return false;
  const gaps = eps.slice(1).map((e, i) => gapDays(eps[i].date, e.date)).sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] <= 3;
}

/**
 * Haftada 3'ten çok yayın: takip eden zaten her gün görür, takvimde önerilmez. Haftalık ve seyrek yayının günü ise
 * unutulabilir. Dörtten az tarihle karar verilmez.
 */
export function tooOften(dates: string[]): boolean {
  if (dates.length < 4) return false;
  const at = dates.map((d) => Date.parse(d)).sort((a, b) => a - b);
  const days = Math.max(1, (at[at.length - 1] - at[0]) / DAY);
  return ((at.length - 1) / days) * 7 > 3;
}

/** Ardışık bölümler arası ortanca gün farkından yayın sıklığı; belirsizse null. */
export function cadence(eps: Ep[]): string | null {
  if (eps.length < 3) return null;
  const sorted = [...eps].sort((a, b) => a.date.localeCompare(b.date));
  const gaps = sorted.slice(1).map((e, i) => gapDays(sorted[i].date, e.date)).sort((a, b) => a - b);
  const g = gaps[Math.floor(gaps.length / 2)];
  if (g <= 1) return "günlük";
  if (g <= 4) return "haftada birkaç bölüm";
  if (g <= 9) return "haftalık";
  if (g <= 17) return "iki haftada bir";
  if (g >= 25 && g <= 35) return "aylık";
  return null;
}

/**
 * @param eps yaklaşan bölümler (pencere içinde)
 * @param finale sezonun son bölümü (biliniyorsa; pencerenin dışında olabilir)
 * @param breakDays bu kadar gün ya da daha uzun boşluk "ara" sayılır
 */
export function markEpisodes(eps: Ep[], finale: Ep | null = null, breakDays = 10): MarkedEp[] {
  const sorted = [...eps].sort((a, b) => a.date.localeCompare(b.date) || a.episode - b.episode);
  const isFinale = (e: Ep) => !!finale && e.episode === finale.episode && e.season === finale.season;
  const out: MarkedEp[] = [];
  const push = (e: Ep, mark: Mark) => {
    if (out.some((x) => x.date === e.date && x.episode === e.episode)) return;
    out.push({ ...e, mark: isFinale(e) ? "finale" : mark });
  };

  if (!isFrequent(sorted)) {
    for (const e of sorted) push(e, e.episode === 1 ? "start" : "normal");
  } else {
    sorted.forEach((e, i) => {
      if (i === 0) return push(e, e.episode === 1 ? "start" : "daily");
      if (gapDays(sorted[i - 1].date, e.date) >= breakDays) {
        push(sorted[i - 1], "before_break");
        push(e, e.episode === 1 ? "start" : "return");
      }
    });
  }
  if (finale && sorted.length && finale.date >= sorted[0].date) push(finale, "finale");
  out.sort((a, b) => a.date.localeCompare(b.date));
  const c = cadence(sorted);
  if (c && out.length) out[0].cadence = c;
  return out;
}

/** Takvim etiketi (Türkçe saklanır; istemci ve bildirim İngilizceye çevirir). */
export function episodeLabel(e: MarkedEp): string {
  const base = baseLabel(e);
  // Günlük dizinin "her gün yeni bölüm" etiketi sıklığı zaten söylüyor.
  return e.cadence && e.mark !== "daily" ? `${base} · ${e.cadence}` : base;
}

function baseLabel(e: MarkedEp): string {
  const s = e.season;
  const ep = s ? `${s}. sezon ${e.episode}. bölüm` : `${e.episode}. bölüm`;
  switch (e.mark) {
    case "start":
      return s ? `${s}. sezon başlıyor` : "Yayına başlıyor";
    case "daily":
      return `${ep} · her gün yeni bölüm`;
    case "before_break":
      return `${ep} · ara öncesi son bölüm`;
    case "return":
      return `${ep} · aradan dönüyor`;
    case "finale":
      return s ? `${s}. sezon finali (${e.episode}. bölüm)` : `Final (${e.episode}. bölüm)`;
    default:
      return ep;
  }
}

export const episodeKind = (e: MarkedEp): "season" | "episode" => (e.mark === "start" ? "season" : "episode");

/**
 * Podcast: bölümler önceden duyurulmaz. Son bölüm dün / bugün çıktıysa "Yeni bölüm: …" (bildirimli); yayın sıklığı
 * belliyse bir sonraki bölümün tahmini günü "Yeni bölüm bekleniyor · haftalık" (bildirimsiz).
 */
export function podcastEvents(
  episodes: { title: string; date: string | null }[],
  today: string,
  /** Etiket kökü: podcastte "bölüm", YouTube kanalında "video" ("Yeni video: …"). */
  noun: "bölüm" | "video" = "bölüm",
): { kind: "episode"; date: string; label: string }[] {
  const dated = episodes
    .filter((e): e is { title: string; date: string } => !!e.date)
    .map((e) => ({ title: e.title, date: e.date.slice(0, 10) }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-12);
  if (!dated.length) return [];
  const out: { kind: "episode"; date: string; label: string }[] = [];
  const last = dated[dated.length - 1];
  const yesterday = new Date(Date.parse(today) - DAY).toISOString().slice(0, 10);
  if (last.date >= yesterday) out.push({ kind: "episode", date: last.date, label: `Yeni ${noun}: ${last.title.slice(0, 80)}` });

  const c = cadence(dated.map((e, i) => ({ date: e.date, season: null, episode: i + 1 })));
  if (c) {
    const gaps = dated.slice(1).map((e, i) => gapDays(dated[i].date, e.date)).sort((a, b) => a - b);
    const step = Math.max(1, gaps[Math.floor(gaps.length / 2)]);
    let next = Date.parse(last.date) + step * DAY;
    while (next <= Date.parse(today)) next += step * DAY; // gecikmiş yayında bir sonraki adıma
    out.push({ kind: "episode", date: new Date(next).toISOString().slice(0, 10), label: `Yeni ${noun} bekleniyor · ${c}` });
  }
  return out;
}

/** Yayınlanan son bölüm ve sıradaki (media_items.metadata.aired); "Güncele gel" düğmesi kullanır. */
export interface Aired {
  last: { season: number; episode: number } | null;
  next: { season: number; episode: number; date: string } | null;
}

/** Kayıt bir güne kadar eski olabilir: sıradaki bölümün günü geçtiyse son yayınlanan odur. */
export function lastAired(aired: unknown, today: string): Aired["last"] {
  const a = aired as Partial<Aired> | null | undefined;
  if (a?.next && a.next.date < today) return { season: a.next.season, episode: a.next.episode };
  return a?.last ?? null;
}

/** Sıradaki bölüm ve günü (bugün dahil); günü geçmişse null: yenisi bir sonraki tazelemede gelir. */
export function nextAiring(aired: unknown, today: string): Aired["next"] {
  const next = (aired as Partial<Aired> | null | undefined)?.next;
  return next && next.date >= today ? next : null;
}
