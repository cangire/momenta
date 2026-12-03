import { assertEquals } from "jsr:@std/assert@1";
import { albumItem, albumTitle, cleanTitle, trackItem } from "./applemusic.ts";

Deno.test("albumTitle: Single / EP eki ayrılır", () => {
  assertEquals(albumTitle("Karma - Single"), { title: "Karma", kind: "Single" });
  assertEquals(albumTitle("Wake Up - EP"), { title: "Wake Up", kind: "EP" });
  assertEquals(albumTitle("Ahde Vefa"), { title: "Ahde Vefa", kind: "Albüm" });
});

Deno.test("albumItem / trackItem: Apple Music kayıtları", () => {
  const a = albumItem({
    wrapperType: "collection",
    collectionId: 693996305,
    collectionName: "Adımı Kalbine Yaz",
    artistId: 102640,
    artistName: "Tarkan",
    artworkUrl100: "https://is1-ssl.mzstatic.com/x/cover.jpg/100x100bb.jpg",
    releaseDate: "2010-05-01T12:00:00Z",
    trackCount: 13,
  });
  assertEquals(a.external_id, "am-album:693996305");
  assertEquals(a.year, 2010);
  assertEquals(a.poster_url, "https://is1-ssl.mzstatic.com/x/cover.jpg/600x600bb.jpg");
  assertEquals(a.metadata.apple_artist_id, 102640);

  const t = trackItem({
    wrapperType: "track",
    kind: "song",
    trackId: 693996306,
    trackName: "Sevdanın Son Vuruşu",
    artistId: 102640,
    artistName: "Tarkan",
    collectionId: 693996305,
    collectionName: "Sevdanın Son Vuruşu - Single",
    trackTimeMillis: 307252,
    previewUrl: "https://audio-ssl.itunes.apple.com/p.m4a",
  });
  assertEquals(t.external_id, "am-track:693996306");
  assertEquals(t.metadata.duration_sec, 307);
  assertEquals(t.metadata.album_title, "Sevdanın Son Vuruşu");
  assertEquals(t.metadata.preview_url, "https://audio-ssl.itunes.apple.com/p.m4a");
});

Deno.test("cleanTitle: içe aktarma ekleri", () => {
  assertEquals(cleanTitle("Bohemian Rhapsody (Remastered 2011)"), "Bohemian Rhapsody");
  assertEquals(cleanTitle("Shape of You [feat. X]"), "Shape of You");
  assertEquals(cleanTitle("Song - Live at Wembley"), "Song");
});
