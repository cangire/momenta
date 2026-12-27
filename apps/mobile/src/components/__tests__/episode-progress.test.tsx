import type { LibraryEntry } from "@momenta/shared";
import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { EpisodeProgress } from "@/components/episode-progress";
import { shortDate } from "@/lib/calendar";
import { t } from "@/lib/i18n";
import { startAgain, undoStartAgain } from "@/lib/finish";
import { getLibraryEntry, saveProgress } from "@/lib/library";

jest.mock("@/components/episode-talk-link", () => ({ EpisodeTalkLink: () => null }));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/report-error", () => ({ logError: jest.fn() }));
jest.mock("@/lib/library", () => ({ getLibraryEntry: jest.fn(), saveProgress: jest.fn(() => Promise.resolve()) }));
jest.mock("@/lib/finish", () => ({
  startAgain: jest.fn(() => Promise.resolve()),
  undoStartAgain: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/providers/auth-provider", () => ({ useAuth: () => ({ session: { user: { id: "me" } } }) }));

const place = (season: number, episode: number) =>
  `${t("episodeProgress.seasonN", { n: season })} ${t("episodeProgress.episodeN", { n: episode })}`;
const catchUp = t("episodeProgress.catchUp", { at: place(2, 9) });

async function open(
  entry: Partial<LibraryEntry> | null,
  props: Partial<React.ComponentProps<typeof EpisodeProgress>> = {},
) {
  jest.mocked(getLibraryEntry).mockResolvedValue(entry as LibraryEntry | null);
  await render(
    <EpisodeProgress
      mediaId="m"
      type="tv"
      seasonEpisodes={[10, 10]}
      lastAired={{ season: 2, episode: 9 }}
      {...props}
    />,
  );
  await act(async () => {});
}
const press = async (text: string) => {
  await fireEvent.press(screen.getByText(text));
  await act(async () => {});
};

beforeEach(() => jest.clearAllMocks());

it("Güncele gel yayınlanan son bölüme götürür; geri al eski yere döndürür", async () => {
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } });
  await press(catchUp);
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 9 }, undefined);
  expect(screen.queryByText(catchUp)).toBeNull();
  await press(t("episodeProgress.undoCatchUp", { at: place(1, 4) }));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 4 }, "in_progress");
  expect(screen.getByText(catchUp)).toBeTruthy();
});

it("bitmiş dizide Hepsini izledim yazar ve bitirir; geri al durumu da geri getirir", async () => {
  await open({ status: "planned", progress: null }, { lastAired: { season: 2, episode: 10 } });
  await press(t("episodeProgress.watchedAll"));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 10 }, "completed");
  await press(t("episodeProgress.undoCatchUp", { at: t("episodeProgress.notStarted") }));
  expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 0 }, "planned");
});

it("güncel olana, bitirdim deyip bölüm işaretlemeyene ve son bölümü bilinmeyene düğme çıkmaz", async () => {
  await open({ status: "in_progress", progress: { season: 2, episode: 9 } });
  expect(screen.queryByText(catchUp)).toBeNull();
  await screen.unmount();
  await open({ status: "completed", progress: null });
  expect(screen.queryByText(catchUp)).toBeNull();
  await screen.unmount();
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } }, { lastAired: null });
  expect(screen.queryByText(catchUp)).toBeNull();
});

describe("Kaldığın yeri yaz", () => {
  const jump = t("episodeProgress.jump");
  const send = t("episodeProgress.jumpWatched");
  const type = (label: string, v: string) => fireEvent.changeText(screen.getByLabelText(label), v);

  it("sezon ve bölüm yazılıp doğrudan oraya gidilir; geri alınabilir", async () => {
    await open({ status: "in_progress", progress: { season: 1, episode: 1 } });
    await press(jump);
    await type(t("episodeProgress.jumpSeason"), "2");
    await type(t("episodeProgress.jumpUnit.episode"), "7");
    await press(send);
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 7 }, undefined);
    await press(t("episodeProgress.undoCatchUp", { at: place(1, 1) }));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 1 }, "in_progress");
  });

  it("sezonun bölüm sayısını aşan ya da olmayan sezon kaydedilmez, nedeni yazılır", async () => {
    await open({ status: "in_progress", progress: { season: 2, episode: 1 } });
    await press(jump);
    await type(t("episodeProgress.jumpUnit.episode"), "11");
    expect(screen.getByText(t("episodeProgress.jumpMax", { count: 10 }))).toBeTruthy();
    await press(send);
    await type(t("episodeProgress.jumpSeason"), "3");
    expect(screen.getByText(t("episodeProgress.jumpSeasonMax", { count: 2 }))).toBeTruthy();
    await press(send);
    expect(saveProgress).not.toHaveBeenCalled();
  });

  it("tek sezonlu uzun animede yalnızca bölüm sorulur", async () => {
    await open({ status: "in_progress", progress: null }, { type: "anime", seasonEpisodes: null, lastAired: null });
    await press(jump);
    expect(screen.queryByLabelText(t("episodeProgress.jumpSeason"))).toBeNull();
    await type(t("episodeProgress.jumpUnit.episode"), "1080");
    await press(send);
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 1080 }, undefined);
  });
});

describe("bitirilmiş dizi", () => {
  const ended = { lastAired: { season: 2, episode: 10 } };
  const banner = t("episodeProgress.finishedTitle");
  const at = (s: number, e: number) =>
    `${t("episodeProgress.seasonN", { n: s })} · ${t("episodeProgress.episodeN", { n: e })}`;

  it("sezon ortasında ya da başta kalmış kayıt son bölümde ve belirgin görünür", async () => {
    for (const progress of [{ season: 1, episode: 4 }, null]) {
      await open({ status: "completed", progress }, ended);
      expect(screen.getByText(banner)).toBeTruthy();
      expect(screen.getByText(at(2, 10))).toBeTruthy();
      expect(screen.queryByText(t("episodeProgress.watchedNext"))).toBeNull();
      await screen.unmount();
    }
  });

  it("geri gidince önce sorulur; vazgeçince bir şey değişmez, evet deyince izliyoruma döner", async () => {
    await open({ status: "completed", progress: { season: 2, episode: 10 } }, ended);
    await press(t("episodeProgress.seasonN", { n: 1 }));
    expect(screen.getByText(t("episodeProgress.rewatchAsk"))).toBeTruthy();
    await press(t("common.cancel"));
    expect(saveProgress).not.toHaveBeenCalled();
    expect(screen.getByText(banner)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(t("common.a11y.decrease")));
    await press(t("episodeProgress.rewatchYes", { at: place(2, 9) }));
    // İlk bitirme tarihi silinmesin diye ayrı kaydedilir; geri alınca o da döner.
    expect(startAgain).toHaveBeenLastCalledWith("m", { season: 2, episode: 9 });
    expect(saveProgress).not.toHaveBeenCalled();
    expect(screen.queryByText(banner)).toBeNull();
    await press(t("episodeProgress.undoCatchUp", { at: place(2, 10) }));
    expect(undoStartAgain).toHaveBeenLastCalledWith("m", { season: 2, episode: 10 });
    expect(screen.getByText(banner)).toBeTruthy();
  });

  it("yeni sezon gelmişse sona atlanmaz; ilerlerken sorulmaz", async () => {
    await open(
      { status: "completed", progress: { season: 2, episode: 10 } },
      { seasonEpisodes: [10, 10, 8], lastAired: { season: 3, episode: 2 } },
    );
    expect(screen.queryByText(banner)).toBeNull();
    expect(screen.getByText(t("episodeProgress.seasonFinished", { n: 2 }))).toBeTruthy();
    await press(t("episodeProgress.watchedFirst"));
    expect(screen.queryByText(t("episodeProgress.rewatchAsk"))).toBeNull();
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 3, episode: 1 }, "in_progress");
  });

  it("Bitirdim deyince son bölüme geçer; yanlış dokunuş geri alınabilir", async () => {
    await open({ status: "in_progress", progress: { season: 1, episode: 4 } }, { ...ended, syncKey: 0 });
    jest
      .mocked(getLibraryEntry)
      .mockResolvedValue({ status: "completed", progress: { season: 2, episode: 10 } } as LibraryEntry);
    await screen.rerender(<EpisodeProgress mediaId="m" type="tv" seasonEpisodes={[10, 10]} {...ended} syncKey={1} />);
    await act(async () => {});
    expect(screen.getByText(banner)).toBeTruthy();
    await press(t("episodeProgress.undoCatchUp", { at: place(1, 4) }));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 4 }, "in_progress");
  });
});

it("geride olana bildirimin neden gelmediği yazılır; güncele gelince kalkar", async () => {
  await open({ status: "in_progress", progress: { season: 1, episode: 4 } });
  expect(screen.getByText(t("episodeProgress.noticesPaused"))).toBeTruthy();
  await press(catchUp);
  expect(screen.queryByText(t("episodeProgress.noticesPaused"))).toBeNull();
});

it("az geride olana, bölüm işaretlemeyene ve tamamlanmış dizide not çıkmaz", async () => {
  const cases: [Partial<LibraryEntry>, number][] = [
    [{ status: "in_progress", progress: { season: 2, episode: 6 } }, 9],
    [{ status: "in_progress", progress: null }, 9],
    [{ status: "in_progress", progress: { season: 1, episode: 4 } }, 10],
  ];
  for (const [entry, episode] of cases) {
    await open(entry, { lastAired: { season: 2, episode } });
    expect(screen.queryByText(t("episodeProgress.noticesPaused"))).toBeNull();
    await screen.unmount();
  }
});

describe("güncel olan", () => {
  const nextAiring = { season: 2, episode: 10, date: "2027-01-03" };
  const text = t("episodeProgress.nextOn", { at: place(2, 10), date: shortDate("2027-01-03").day });
  const watchedNext = t("episodeProgress.watchedNext");

  it("sıradaki bölümün gününü görür; + ile ilerleyebilir ama dizi bitmiş sayılmaz", async () => {
    await open({ status: "in_progress", progress: { season: 2, episode: 9 } }, { nextAiring });
    expect(screen.getByTestId("finished-banner")).toBeTruthy();
    expect(screen.getByText(t("episodeProgress.caughtUp"))).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(watchedNext)).toBeNull();
    await fireEvent.press(screen.getByLabelText(t("common.a11y.increase")));
    await act(async () => {});
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 10 }, undefined);
    // Sıradakini de izlemiş: günü yazmaz.
    expect(screen.queryByText(text)).toBeNull();
    expect(screen.getByText(t("episodeProgress.caughtUp"))).toBeTruthy();
  });

  it("sezon arasında yeni sezonun günü; geride olana eski düğme", async () => {
    const season3 = { seasonEpisodes: [10, 10, 8], lastAired: { season: 2, episode: 10 } };
    const at = { season: 3, episode: 1, date: "2027-01-03" };
    await open({ status: "completed", progress: { season: 2, episode: 10 } }, { ...season3, nextAiring: at });
    expect(
      screen.getByText(t("episodeProgress.nextOn", { at: place(3, 1), date: shortDate(at.date).day })),
    ).toBeTruthy();
    await screen.unmount();
    await open({ status: "in_progress", progress: { season: 1, episode: 9 } }, season3);
    expect(screen.getByText(watchedNext)).toBeTruthy();
  });

  it("son bölümü yayınlanmadan işaretleyen, yayınlanınca bitirebilir", async () => {
    await open(
      { status: "in_progress", progress: { season: 2, episode: 10 } },
      { lastAired: { season: 2, episode: 10 } },
    );
    await press(t("episodeProgress.watchedAll"));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 10 }, "completed");
  });
});

it("yeri yazıp hâlâ geride kalana hem Geri al hem Güncele gel görünür", async () => {
  await open({ status: "in_progress", progress: { season: 1, episode: 2 } });
  await press(t("episodeProgress.jump"));
  await fireEvent.changeText(screen.getByLabelText(t("episodeProgress.jumpUnit.episode")), "5");
  await press(t("episodeProgress.jumpWatched"));
  await act(async () => {});
  expect(screen.getByText(t("episodeProgress.undoCatchUp", { at: place(1, 2) }))).toBeTruthy();
  expect(screen.getByTestId("catch-up")).toBeTruthy();
});

describe("sezon bitince", () => {
  const seasonBanner = t("episodeProgress.seasonFinished", { n: 1 });
  const finishSeason = t("episodeProgress.finishSeason", { n: 1 });

  it("son bölüm işaretlenince sonraki sezonun başına geçer; geri alınabilir", async () => {
    await open({ status: "in_progress", progress: { season: 1, episode: 9 } });
    // Tek bölüm kalmış: ayrı düğme gerekmez.
    expect(screen.queryByText(finishSeason)).toBeNull();
    await press(t("episodeProgress.watchedNext"));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 10 }, undefined);
    expect(screen.getByText(seasonBanner)).toBeTruthy();
    expect(screen.getByText(t("episodeProgress.upNext", { at: place(2, 1) }))).toBeTruthy();
    expect(screen.getByText(t("episodeProgress.watchedFirst"))).toBeTruthy();
    await press(t("episodeProgress.undoCatchUp", { at: place(1, 9) }));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 9 }, "in_progress");
    expect(screen.queryByText(seasonBanner)).toBeNull();
  });

  it("'1. sezonu bitirdim' sezonun ortasından geçirir; − son bölümü geri alır", async () => {
    await open({ status: "in_progress", progress: { season: 1, episode: 4 } });
    await press(finishSeason);
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 10 }, undefined);
    await fireEvent.press(screen.getByLabelText(t("common.a11y.decrease")));
    await act(async () => {});
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 1, episode: 9 }, undefined);
  });

  it("zaten sezon sonunda duran da sonraki sezonu görür; sıradaki dokunuş ilk bölümü işaretler", async () => {
    await open({ status: "in_progress", progress: { season: 1, episode: 10 } });
    expect(screen.getByText(seasonBanner)).toBeTruthy();
    await press(t("episodeProgress.watchedFirst"));
    expect(saveProgress).toHaveBeenLastCalledWith("me", "m", { season: 2, episode: 1 }, undefined);
  });

  it("sonraki sezon yayınlanmadıysa ve son sezonda düğme çıkmaz, yer değişmez", async () => {
    await open(
      { status: "in_progress", progress: { season: 1, episode: 4 } },
      { lastAired: { season: 1, episode: 10 } },
    );
    expect(screen.queryByText(finishSeason)).toBeNull();
    await screen.unmount();
    await open({ status: "in_progress", progress: { season: 2, episode: 4 } });
    expect(screen.queryByText(t("episodeProgress.finishSeason", { n: 2 }))).toBeNull();
  });
});
