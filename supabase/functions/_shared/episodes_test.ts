import { assertEquals } from "jsr:@std/assert@1";
import { cadence, episodeLabel, isFrequent, markEpisodes, podcastEvents, type Ep, lastAired, nextAiring } from "./episodes.ts";

const day = (n: number) => new Date(Date.UTC(2026, 11, 1) + n * 86_400_000).toISOString().slice(0, 10);
const run = (from: number, count: number, step: number, firstEp: number, season = 1): Ep[] =>
  Array.from({ length: count }, (_, i) => ({ date: day(from + i * step), season, episode: firstEp + i }));

Deno.test("haftalık dizi: bütün bölümler kalır, final işaretli", () => {
  const eps = run(0, 6, 7, 3);
  const out = markEpisodes(eps, eps[5]);
  assertEquals(out.length, 6);
  assertEquals(out[5].mark, "finale");
  assertEquals(episodeLabel(out[5]), "1. sezon finali (8. bölüm)");
  assertEquals(episodeLabel(out[0]), "1. sezon 3. bölüm · haftalık");
  assertEquals(isFrequent(eps), false);
});

Deno.test("günlük dizi: başlangıç, ara öncesi, dönüş ve final", () => {
  // 20 bölüm her gün, 14 gün ara, sonra 10 bölüm her gün; final 40. bölüm pencerenin dışında.
  const eps = [...run(0, 20, 1, 101), ...run(33, 10, 1, 121)];
  const finale = { date: day(60), season: 1, episode: 150 };
  const out = markEpisodes(eps, finale);
  assertEquals(
    out.map((e) => e.mark),
    ["daily", "before_break", "return", "finale"],
  );
  assertEquals(out.map((e) => e.episode), [101, 120, 121, 150]);
  assertEquals(episodeLabel(out[0]), "1. sezon 101. bölüm · her gün yeni bölüm");
});

Deno.test("günlük anime sezon başlangıcı", () => {
  const eps = run(2, 12, 1, 1).map((e) => ({ ...e, season: null }));
  const out = markEpisodes(eps, null);
  assertEquals(out.length, 1);
  assertEquals(episodeLabel(out[0]), "Yayına başlıyor · günlük");
});

Deno.test("yayın sıklığı", () => {
  assertEquals(cadence(run(0, 5, 1, 1)), "günlük");
  assertEquals(cadence(run(0, 5, 3, 1)), "haftada birkaç bölüm");
  assertEquals(cadence(run(0, 5, 7, 1)), "haftalık");
  assertEquals(cadence(run(0, 4, 14, 1)), "iki haftada bir");
  assertEquals(cadence(run(0, 4, 30, 1)), "aylık");
  assertEquals(cadence(run(0, 2, 7, 1)), null);
  assertEquals(episodeLabel(markEpisodes(run(0, 4, 30, 1))[0]), "1. sezon başlıyor · aylık");
});

Deno.test("podcast: yeni bölüm ve tahmini sonraki", () => {
  const eps = [0, 7, 14, 21].map((n) => ({ title: `Bölüm ${n}`, date: `${day(n)}T05:00:00Z` }));
  const out = podcastEvents(eps, day(21));
  assertEquals(out, [
    { kind: "episode", date: day(21), label: "Yeni bölüm: Bölüm 21" },
    { kind: "episode", date: day(28), label: "Yeni bölüm bekleniyor · haftalık" },
  ]);
  // Son bölüm eskiyse yalnızca tahmin; gecikmişse bir sonraki adıma kayar.
  assertEquals(podcastEvents(eps, day(30)), [
    { kind: "episode", date: day(35), label: "Yeni bölüm bekleniyor · haftalık" },
  ]);
});

Deno.test("lastAired: sıradaki bölümün günü geçtiyse son yayınlanan odur", () => {
  const aired = { last: { season: 2, episode: 8 }, next: { season: 2, episode: 9, date: "2026-12-27" } };
  assertEquals(lastAired(aired, "2026-12-27"), { season: 2, episode: 8 });
  assertEquals(lastAired(aired, "2026-12-28"), { season: 2, episode: 9 });
  assertEquals(lastAired({ last: { season: 1, episode: 5 }, next: null }, "2026-12-28"), { season: 1, episode: 5 });
  assertEquals(lastAired(undefined, "2026-12-28"), null);
});

Deno.test("nextAiring: günü gelmemiş ya da bugün olan sıradaki bölüm", () => {
  const next = { season: 2, episode: 9, date: "2026-12-27" };
  assertEquals(nextAiring({ last: null, next }, "2026-12-27"), next);
  assertEquals(nextAiring({ last: null, next }, "2026-12-28"), null);
  assertEquals(nextAiring(null, "2026-12-28"), null);
});
