import { assertEquals } from "jsr:@std/assert@1";
import { albumItem, albumTitle, capPerArtist, cleanTitle, leadArtist, pickTrack, trackItem } from "./applemusic.ts";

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
    primaryGenreName: "Türkçe Pop",
  });
  assertEquals(t.genres, ["Şarkı", "Türkçe Pop"]);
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

Deno.test("leadArtist: ortak şarkılarda ana sanatçı", () => {
  assertEquals(leadArtist("BLOK3"), "blok3");
  assertEquals(leadArtist("BLOK3 & Motive"), "blok3");
  assertEquals(leadArtist("Blok3, Ati242"), "blok3");
  assertEquals(leadArtist("Dua Lipa feat. DaBaby"), "dua lipa");
  assertEquals(leadArtist("Sezen Aksu ve Tarkan"), "sezen aksu");
  // Adın içindeki harfler bölmez.
  assertEquals(leadArtist("Xavier"), "xavier");
  assertEquals(leadArtist("Lil Nas X"), "lil nas x");
  assertEquals(leadArtist("Mavi Gri"), "mavi gri");
});

Deno.test("capPerArtist: sanatçı başına en fazla 2, sıra korunur, sınır", () => {
  const list = ["BLOK3", "BLOK3 & Motive", "manifest", "BLOK3", "Mabel Matiz", "blok3", "manifest", "manifest", "Zeki"];
  assertEquals(capPerArtist(list, (a) => a), ["BLOK3", "BLOK3 & Motive", "manifest", "Mabel Matiz", "manifest", "Zeki"]);
  assertEquals(capPerArtist(list, (a) => a, 2, 3), ["BLOK3", "BLOK3 & Motive", "manifest"]);
  assertEquals(capPerArtist(list, (a) => a, 1), ["BLOK3", "manifest", "Mabel Matiz", "Zeki"]);
});

Deno.test("pickTrack: adı tam uyan kayıt akustik sürümün önüne geçer, başka sanatçı seçilmez", () => {
  const song = (artistName: string, trackName: string) =>
    ({ wrapperType: "track", artistName, trackName }) as Parameters<typeof pickTrack>[0][number];
  const list = [song("Radiohead", "Creep (Acoustic)"), song("TLC", "Creep"), song("Radiohead", "Creep")];
  assertEquals(pickTrack(list, "Creep", "Radiohead"), list[2]);
  assertEquals(pickTrack(list.slice(0, 2), "Creep", "Radiohead"), list[0]);
  assertEquals(pickTrack(list, "Creep", "Duman"), null);
});
