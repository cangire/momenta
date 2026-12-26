import { strToU8, zipSync } from "fflate";
import { Platform } from "react-native";

import { matchEntries, parseVideoFile, saveImported, type VideoSource } from "@/lib/video-import";
import { createSupabaseMock } from "@/test-utils/supabase-mock";

const mockDb = createSupabaseMock();
jest.mock("@/lib/supabase", () => ({
  get supabase() {
    return mockDb.supabase;
  },
}));
beforeEach(() => mockDb.reset());

// Dosya, web'deki gibi doğrudan okunur (telefondaki okuyucu testte yüklenemiyor).
const read = (source: Exclude<VideoSource, "anilist" | "paste">, data: string | Uint8Array) => {
  jest.replaceProperty(Platform, "OS", "web");
  const bytes = typeof data === "string" ? strToU8(data) : data;
  const file = { arrayBuffer: () => Promise.resolve(bytes) } as unknown as File;
  return parseVideoFile(source, { uri: "file://x", name: "x.csv", file });
};

it("Letterboxd: izlenen gün günlükten, en sonuncusu; günlükte yoksa boş", async () => {
  const zip = zipSync({
    "watched.csv": strToU8("Date,Name,Year\n2026-12-01,Dune,2021\n2026-12-01,Alien,1979"),
    "diary.csv": strToU8(
      "Date,Name,Year,Watched Date\n2026-12-01,Dune,2021,2024-03-02\n2026-12-01,Dune,2021,2022-01-01",
    ),
    "ratings.csv": strToU8("Date,Name,Year,Rating\n2026-12-01,Dune,2021,4.5"),
  });
  const list = await read("letterboxd", zip);
  expect(list.map((e) => [e.title, e.rating, e.finishedOn])).toEqual([
    ["Dune", 9, "2024-03-02"],
    ["Alien", null, null],
  ]);
});

it("Netflix, IMDb ve MyAnimeList tarihleri okunur; boş tarih atlanır", async () => {
  const [netflix] = await read("netflix", 'Title,Date\n"Dune","5/31/24"');
  expect(netflix.finishedOn).toBe("2024-05-31");
  const imdb = await read("imdb", "Const,Title,Your Rating,Date Rated\ntt1,A,8,2023-02-03\ntt2,B,,");
  expect(imdb.map((e) => e.finishedOn)).toEqual(["2023-02-03", null]);
  const mal = await read(
    "mal",
    ["2020-07-08", "0000-00-00"]
      .map(
        (d, i) => `<anime><series_animedb_id>${i + 1}</series_animedb_id><my_finish_date>${d}</my_finish_date></anime>`,
      )
      .join(""),
  );
  expect(mal.map((e) => e.finishedOn)).toEqual(["2020-07-08", null]);
});

it("bitirme tarihi eşleştirmeden kaydetmeye taşınır, aynı yapımda en sonuncusu kalır", async () => {
  mockDb.respond("fn:video-match", { data: { items: [{ id: "m1" }, { id: "m1" }] } });
  const entry = { title: "Dune", year: 2021, kind: "movie" as const, status: "completed" as const, rating: 9 };
  const { matched } = await matchEntries(
    [
      { ...entry, finishedOn: "2022-01-01" },
      { ...entry, finishedOn: "2024-03-02" },
    ],
    jest.fn(),
  );
  await saveImported("me", matched);
  expect(mockDb.call("rpc:import_library").first("rpc")).toEqual({
    p_items: [{ media_id: "m1", status: "completed", rating: 9, finished_on: "2024-03-02" }],
  });
});
