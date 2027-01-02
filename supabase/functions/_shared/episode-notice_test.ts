import { assertEquals } from "jsr:@std/assert@1";
import { episodeOf, wantsEpisode, type WatchEntry } from "./episode-notice.ts";
import { episodeLabel, type MarkedEp } from "./episodes.ts";

const at = (season: number | null, episode: number | null, status = "in_progress"): WatchEntry => ({
  status,
  progress_season: season,
  progress_episode: episode,
});

Deno.test("episodeOf: takvimin yazdığı bütün etiketler okunur", () => {
  const marks: MarkedEp["mark"][] = ["normal", "daily", "before_break", "return", "finale"];
  for (const mark of marks) {
    for (const season of [2, null]) {
      for (const cadence of [undefined, "haftalık"]) {
        const label = episodeLabel({ date: "2026-12-27", season, episode: 9, mark, cadence });
        assertEquals(episodeOf(label), { season, episode: 9 }, label);
      }
    }
  }
  assertEquals(episodeOf("2. sezon başlıyor · haftalık"), { season: 2, episode: 1 });
  assertEquals(episodeOf("Yayına başlıyor"), { season: null, episode: 1 });
  assertEquals(episodeOf("Çıkış"), null);
});

Deno.test("wantsEpisode: 1. sezondaki kişiye 2. sezonun bölümü bildirilmez, güncel olana bildirilir", () => {
  const label = "2. sezon 9. bölüm";
  assertEquals(wantsEpisode(at(1, 4), label, [10, 10]), false);
  assertEquals(wantsEpisode(at(2, 8), label, [10, 10]), true);
  // Üç bölüm biriktiren hâlâ güncel, dört biriktiren değil.
  assertEquals(wantsEpisode(at(2, 5), label, [10, 10]), true);
  assertEquals(wantsEpisode(at(2, 4), label, [10, 10]), false);
  // Zaten izlemiş (erken yayın): yine gelir.
  assertEquals(wantsEpisode(at(3, 1), label, [10, 10]), true);
});

Deno.test("wantsEpisode: yeni sezon, önceki sezonu bitirene ya da bitirmek üzere olana", () => {
  const label = "2. sezon başlıyor";
  assertEquals(wantsEpisode(at(1, 10), label, [10, 10]), true);
  assertEquals(wantsEpisode(at(1, 7), label, [10]), true);
  assertEquals(wantsEpisode(at(1, 4), label, [10]), false);
  // Bölüm sayısı bilinmiyorsa önceki sezondakine gelir, daha geridekine gelmez.
  assertEquals(wantsEpisode(at(1, 4), label, null), true);
  assertEquals(wantsEpisode(at(1, 4), "3. sezon başlıyor", null), false);
});

Deno.test("wantsEpisode: başlamamış olana yalnızca ilk bölüm; bitirene ve bölüm işaretlemeyene hepsi", () => {
  assertEquals(wantsEpisode(at(null, null, "planned"), "1. sezon başlıyor", null), true);
  assertEquals(wantsEpisode(at(null, null, "planned"), "Yayına başlıyor", null), true);
  assertEquals(wantsEpisode(at(null, null, "planned"), "2. sezon başlıyor", null), false);
  assertEquals(wantsEpisode(at(null, null, "planned"), "1. sezon 3. bölüm", null), false);
  assertEquals(wantsEpisode(at(1, 4, "completed"), "2. sezon 9. bölüm", [10, 10]), true);
  assertEquals(wantsEpisode(at(null, null), "2. sezon 9. bölüm", [10, 10]), true);
});

Deno.test("wantsEpisode: sezonsuz anime bölümü", () => {
  assertEquals(wantsEpisode(at(1, 11), "12. bölüm", null), true);
  assertEquals(wantsEpisode(at(1, 2), "12. bölüm", null), false);
  // Kişi sezonlu, takvim sezonsuz sayıyor: karşılaştırılamaz, gelir.
  assertEquals(wantsEpisode(at(20, 3), "1100. bölüm", null), true);
});

Deno.test("wantsEpisode: yeniden izleyene, daha önce geldiği yere göre bildirilir", () => {
  const label = "2. sezon 9. bölüm";
  assertEquals(wantsEpisode({ ...at(1, 1), kept_season: 2, kept_episode: 8 }, label, [10, 10]), true);
  assertEquals(wantsEpisode({ ...at(1, 1), kept_season: 1, kept_episode: 9 }, label, [10, 10]), false);
});
