import { bigPoster } from "@/lib/big-poster";

it("bilinen kaynaklarda büyük kapağı ister, diğer adreslere dokunmaz", () => {
  expect(bigPoster("https://image.tmdb.org/t/p/w342/a.jpg")).toBe("https://image.tmdb.org/t/p/w780/a.jpg");
  expect(bigPoster("https://images.igdb.com/igdb/image/upload/t_cover_big/a.jpg")).toBe(
    "https://images.igdb.com/igdb/image/upload/t_720p/a.jpg",
  );
  expect(bigPoster("https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/a.jpg")).toContain("/cover/large/");
  expect(bigPoster("https://covers.openlibrary.org/b/id/1-L.jpg")).toBe("https://covers.openlibrary.org/b/id/1-L.jpg");
});
