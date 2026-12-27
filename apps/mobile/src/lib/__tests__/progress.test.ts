import {
  finishedAt,
  finishPlace,
  catchUpTarget,
  isAiring,
  isPodcastActive,
  isSteppable,
  noticesPaused,
  progressLabel,
  rollSeason,
  stepProgress,
  type ProgressInfo,
} from "@/lib/progress";
import { t } from "@/lib/i18n";

const info = (p: Partial<ProgressInfo> = {}): ProgressInfo => ({
  seasonEpisodes: null,
  readTotal: null,
  ongoing: false,
  videoSeries: false,
  ...p,
});

describe("isSteppable", () => {
  it("dizi, anime ve okuma serileri artırılabilir", () => {
    for (const type of ["tv", "anime", "manga", "novel", "comic", "podcast"] as const)
      expect(isSteppable(type, null)).toBe(true);
  });
  it("film, oyun, kitap artırılamaz", () => {
    for (const type of ["movie", "game", "book", "music", "article", "audiobook"] as const)
      expect(isSteppable(type, null)).toBe(false);
  });
  it("YouTube yalnızca video serisiyse", () => {
    expect(isSteppable("youtube", info())).toBe(false);
    expect(isSteppable("youtube", info({ videoSeries: true }))).toBe(true);
  });
});

describe("stepProgress (dizi)", () => {
  const tv = info({ seasonEpisodes: [3, 2] });

  it("sezon içinde bir ileri", () => {
    expect(stepProgress("tv", tv, { season: 1, episode: 1 }, 1)).toEqual({ season: 1, episode: 2, done: false });
  });
  it("sezon sonunda sonraki sezonun ilk bölümüne geçer", () => {
    expect(stepProgress("tv", tv, { season: 1, episode: 3 }, 1)).toEqual({ season: 2, episode: 1, done: false });
  });
  it("son bölüme gelince bitti", () => {
    expect(stepProgress("tv", tv, { season: 2, episode: 1 }, 1)).toEqual({ season: 2, episode: 2, done: true });
  });
  it("son bölümden ileri gidilmez", () => {
    expect(stepProgress("tv", tv, { season: 2, episode: 2 }, 1)).toBeNull();
  });
  it("sezon başında geri: önceki sezonun son bölümü", () => {
    expect(stepProgress("tv", tv, { season: 2, episode: 1 }, -1)).toEqual({ season: 1, episode: 3, done: false });
  });
  it("önceki sezonun bölüm sayısı bilinmiyorsa 0'a iner", () => {
    expect(stepProgress("tv", info(), { season: 2, episode: 1 }, -1)).toEqual({ season: 2, episode: 0, done: false });
  });
  it("ilk bölümden geri: başlanmadı (0)", () => {
    expect(stepProgress("tv", tv, { season: 1, episode: 1 }, -1)).toEqual({ season: 1, episode: 0, done: false });
  });
  it("başlangıçtan geri gidilmez", () => {
    expect(stepProgress("tv", tv, { season: 1, episode: 0 }, -1)).toBeNull();
  });
  it("bölüm sayısı bilinmeyen dizi sınırsız ilerler", () => {
    expect(stepProgress("tv", null, { season: 1, episode: 99 }, 1)).toEqual({ season: 1, episode: 100, done: false });
  });
});

describe("stepProgress (okuma)", () => {
  it("toplam bilinen bitmiş seride son bölümde bitti", () => {
    expect(stepProgress("manga", info({ readTotal: 10 }), { season: 1, episode: 9 }, 1)).toEqual({
      season: 1,
      episode: 10,
      done: true,
    });
  });
  it("süren seride toplam eski olabilir: bitti yapılmaz, ileri gidilir", () => {
    expect(stepProgress("manga", info({ readTotal: 10, ongoing: true }), { season: 1, episode: 10 }, 1)).toEqual({
      season: 1,
      episode: 11,
      done: false,
    });
  });
});

describe("progressLabel", () => {
  it("başlanmamış", () => {
    expect(progressLabel("tv", null, { season: 1, episode: 0 } as never)).toBe("Başla");
    expect(progressLabel("manga", null, null as never)).toBe("Başla");
  });
  it("tek sezonlu dizi bölüm numarası, çok sezonlu S · B", () => {
    expect(progressLabel("tv", info({ seasonEpisodes: [10] }), { season: 1, episode: 4 } as never)).toBe("4. bölüm");
    expect(progressLabel("tv", info({ seasonEpisodes: [10, 8] }), { season: 2, episode: 5 } as never)).toBe("S2 · B5");
  });
  it("okuma türleri kendi birimiyle, toplam varsa /toplam", () => {
    expect(progressLabel("manga", info({ readTotal: 120 }), { season: 1, episode: 12 } as never)).toBe("Böl. 12/120");
    expect(progressLabel("novel", null, { season: 1, episode: 3 } as never)).toBe("Cilt 3");
    expect(progressLabel("comic", null, { season: 1, episode: 7 } as never)).toBe("#7");
    expect(progressLabel("youtube", null, { season: 1, episode: 2 } as never)).toBe("Video 2");
  });
});

describe("podcast", () => {
  it("bölüm bölüm ilerler, toplam olmadığı için hiç 'bitti' olmaz", () => {
    expect(stepProgress("podcast", info(), { season: 1, episode: 0 }, 1)).toEqual({
      season: 1,
      episode: 1,
      done: false,
    });
    expect(stepProgress("podcast", info(), { season: 1, episode: 250 }, 1)).toEqual({
      season: 1,
      episode: 251,
      done: false,
    });
  });
  it("etiket: 'N. bölüm'", () => {
    expect(progressLabel("podcast", info(), { season: 1, episode: 12 })).toBe(t("libraryPoster.episode", { n: 12 }));
  });
});

describe("catchUpTarget (Güncele gel)", () => {
  const at = (season: number, episode: number) => ({ season, episode });

  it("yayınlanan son bölüme götürür, yayınlanmamışa değil", () => {
    expect(catchUpTarget([10, 10], at(2, 9), at(1, 4))).toEqual({ season: 2, episode: 9, all: false });
    expect(catchUpTarget([10, 10], at(2, 10), at(1, 4))).toEqual({ season: 2, episode: 10, all: true });
    // Toplamı bilinmeyen anime.
    expect(catchUpTarget(null, at(1, 1100), at(1, 0))).toEqual({ season: 1, episode: 1100, all: false });
  });

  it("güncelse, bir bölüm gerideyse ya da bilgi yoksa düğme yok", () => {
    expect(catchUpTarget([10, 10], at(2, 9), at(2, 9))).toBeNull();
    expect(catchUpTarget([10, 10], at(2, 9), at(2, 8))).toBeNull();
    expect(catchUpTarget([10, 10], at(2, 1), at(1, 10))).toBeNull();
    expect(catchUpTarget([10, 10], at(1, 10), at(2, 1))).toBeNull();
    expect(catchUpTarget([10, 10], null, at(1, 1))).toBeNull();
    // Sezon listesi eski kalmış: olmayan sezona götürmez.
    expect(catchUpTarget([10], at(2, 3), at(1, 1))).toBeNull();
  });
});

it("noticesPaused: sunucudaki bildirim kuralıyla aynı sınır (3 bölüm)", () => {
  const at = (season: number, episode: number) => ({ season, episode });
  expect(noticesPaused([10, 10], at(2, 9), at(1, 4))).toBe(true);
  expect(noticesPaused([10, 10], at(2, 9), at(2, 6))).toBe(false);
  expect(noticesPaused([10, 10], at(2, 9), at(2, 5))).toBe(true);
  expect(noticesPaused([10, 10], at(2, 2), at(1, 9))).toBe(false);
  expect(noticesPaused(null, at(2, 2), at(1, 4))).toBe(false);
  expect(noticesPaused(null, at(3, 1), at(1, 4))).toBe(true);
  expect(noticesPaused([10], null, at(1, 4))).toBe(false);
});

it("isAiring: yayınlanmamış bölümü varsa sürüyor; sezon arası ve bitmiş dizi değil", () => {
  expect(isAiring([10, 10], { season: 2, episode: 9 })).toBe(true);
  expect(isAiring([10, 10], { season: 2, episode: 10 })).toBe(false);
  // 3. sezon duyurulmuş, başlamamış.
  expect(isAiring([10, 10, 8], { season: 2, episode: 10 })).toBe(false);
  expect(isAiring(null, { season: 1, episode: 1100 })).toBe(true);
  expect(isAiring([10], null)).toBe(false);
});

it("stepProgress: son bölüm yayınlanmadan dizi bitmiş sayılmaz, ama ilerlenebilir", () => {
  const tv = (episode: number) => info({ seasonEpisodes: [10], lastAired: { season: 1, episode } });
  expect(stepProgress("tv", tv(9), { season: 1, episode: 9 }, 1)).toEqual({ season: 1, episode: 10, done: false });
  expect(stepProgress("tv", tv(10), { season: 1, episode: 9 }, 1)).toEqual({ season: 1, episode: 10, done: true });
});

describe("bitirme yeri", () => {
  const info = (p: object) => ({ seasonEpisodes: null, readTotal: null, ongoing: false, videoSeries: false, ...p });

  it("yayınlanan son bölüm; duyurulmuş sezon sayılmaz, bilinmiyorsa null", () => {
    expect(finishPlace("tv", info({ seasonEpisodes: [10, 8] }))).toEqual({ season: 2, episode: 8 });
    expect(finishPlace("tv", info({ seasonEpisodes: [10, 8], lastAired: { season: 1, episode: 10 } }))).toEqual({
      season: 1,
      episode: 10,
    });
    expect(finishPlace("manga", info({ readTotal: 120 }))).toEqual({ season: 1, episode: 120 });
    expect(finishPlace("manga", info({ readTotal: 120, ongoing: true }))).toBeNull();
    expect(finishPlace("movie", info({}))).toBeNull();
  });

  it("ortada kalan kayıt sona taşınır, sezon sonundaki yeni sezon için yerinde kalır", () => {
    const end = { season: 3, episode: 8 };
    expect(finishedAt({ season: 1, episode: 4 }, end, [10, 10, 8])).toEqual(end);
    expect(finishedAt({ season: 1, episode: 0 }, end, [10, 10, 8])).toEqual(end);
    expect(finishedAt({ season: 2, episode: 10 }, end, [10, 10, 8])).toEqual({ season: 2, episode: 10 });
  });
});

it("isPodcastActive: son bölümü iki aydan yeniyse yayında; tarihi bilinmeyen bitmiş sayılır", () => {
  const now = Date.parse("2026-12-27T12:00:00Z");
  expect(isPodcastActive(["2026-12-10T05:00:00Z"], now)).toBe(true);
  // Kayıtlardan biri eskiyse yenisi geçerli.
  expect(isPodcastActive(["2026-05-01T05:00:00Z", "2026-12-10T05:00:00Z"], now)).toBe(true);
  expect(isPodcastActive(["2026-10-01T05:00:00Z"], now)).toBe(false);
  expect(isPodcastActive([null, undefined], now)).toBe(false);
});

it("rollSeason: sezonun son bölümünde sonraki sezonun başına geçer", () => {
  const roll = (at: { season: number; episode: number }, last: { season: number; episode: number } | null = null) =>
    rollSeason([10, 8, 6], last, at);
  expect(roll({ season: 1, episode: 10 })).toEqual({ season: 2, episode: 0 });
  expect(roll({ season: 1, episode: 9 })).toEqual({ season: 1, episode: 9 });
  // Son sezon ve henüz başlamamış sezon: yerinde kalır.
  expect(roll({ season: 3, episode: 6 })).toEqual({ season: 3, episode: 6 });
  expect(roll({ season: 2, episode: 8 }, { season: 2, episode: 8 })).toEqual({ season: 2, episode: 8 });
  expect(roll({ season: 2, episode: 8 }, { season: 3, episode: 1 })).toEqual({ season: 3, episode: 0 });
  expect(rollSeason(null, null, { season: 1, episode: 5 })).toEqual({ season: 1, episode: 5 });
});

it("kart etiketi: sezon bitince sonraki sezonu yazar; + ilk bölümüne geçer, − son bölümü geri alır", () => {
  const tv = info({ seasonEpisodes: [3, 2] });
  const end = { season: 1, episode: 3 };
  expect(progressLabel("tv", tv, end)).toBe(t("libraryPoster.seasonNext", { n: 2 }));
  expect(stepProgress("tv", tv, end, 1)).toEqual({ season: 2, episode: 1, done: false });
  expect(stepProgress("tv", tv, end, -1)).toEqual({ season: 1, episode: 2, done: false });
});
