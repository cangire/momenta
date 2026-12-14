import { assertEquals } from "jsr:@std/assert@1";
import { characterNames, comicItem, creditNames, gcdGenres, gcdQuery, groupSeries, parseSeries, pickSeries, type GcdSeries } from "./comics.ts";
import { isoDurationMinutes } from "./itunes.ts";

Deno.test("parseSeries: Apple Books başlıkları", () => {
  assertEquals(parseSeries("Batman (2011-2016) #9"), { name: "Batman", year: 2011, first: false });
  assertEquals(parseSeries("Watchmen (1986-) #1"), { name: "Watchmen", year: 1986, first: true });
  assertEquals(parseSeries("Saga #1"), { name: "Saga", year: null, first: true });
  assertEquals(parseSeries("Saga, Vol. 3"), { name: "Saga", year: null, first: false });
  assertEquals(parseSeries("Saga vol. 10"), { name: "Saga", year: null, first: false });
  assertEquals(parseSeries("Batman: Year One"), { name: "Batman: Year One", year: null, first: true });
  assertEquals(parseSeries("Watchmen (2019 Edition)").name, "Watchmen");
  assertEquals(parseSeries("Watchmen: The Deluxe Edition").name, "Watchmen");
  assertEquals(parseSeries("The Sandman Book One"), { name: "The Sandman", year: null, first: true });
  assertEquals(parseSeries("Saga: Compendium One").name, "Saga");
  assertEquals(parseSeries("Batman: Hush #1 Batman Day Special Edition (2022) #1").name, "Batman: Hush");
  assertEquals(parseSeries("Dark Nights: The Batman Who Laughs #1 SE (Direct Market) (2019-) #1"), {
    name: "Dark Nights: The Batman Who Laughs",
    year: 2019,
    first: true,
  });
  assertEquals(parseSeries("Ultimate Spider-Man, Vol. 1: Power and Responsibility"), {
    name: "Ultimate Spider-Man",
    year: null,
    first: true,
  });
});

Deno.test("groupSeries: sayılar seride toplanır, kapak ilk sayıdan", () => {
  const g = groupSeries([
    { trackId: 3, trackName: "Saga #69", releaseDate: "2024-01-01", artistName: "Brian K. Vaughan & Fiona Staples", artworkUrl100: "https://x/69/100x100bb.jpg" },
    { trackId: 1, trackName: "Saga #1", releaseDate: "2012-03-14", artworkUrl100: "https://x/1/100x100bb.jpg" },
    { trackId: 2, trackName: "Saga, Vol. 1", releaseDate: "2012-10-10" },
  ]);
  assertEquals(g.length, 1);
  assertEquals(g[0].rep.trackId, 1);
  assertEquals(g[0].firstYear, 2012);
  assertEquals(g[0].authors, ["Brian K. Vaughan", "Fiona Staples"]);
  const item = comicItem(g[0]);
  assertEquals(item.external_id, "comic:saga:2012");
  assertEquals(item.poster_url, "https://x/1/600x600bb.jpg");
  assertEquals(item.metadata.apple_book_id, 1);
});

Deno.test("pickSeries: aynı ad, İngilizce, ABD ve çok sayılı önce", () => {
  const s = (id: number, name: string, country: string, n: number, language = "en"): GcdSeries => ({
    api_url: `https://www.comics.org/api/series/${id}/?format=json`,
    name,
    country,
    language,
    active_issues: Array(n).fill(""),
    year_began: 2016,
    year_ended: null,
    publishing_format: "",
    publisher: null,
  });
  const hit = pickSeries(
    [s(1, "All Star Batman", "us", 60), s(2, "Batman", "gb", 900), s(3, "Batman", "us", 897), s(4, "Batman", "mx", 5, "es")],
    "Batman",
  );
  assertEquals(hit?.api_url.includes("/3/"), true);
  assertEquals(pickSeries([s(5, "The Sandman", "us", 75)], "Sandman") !== null, true);
});

Deno.test("gcdQuery: adres için / öncesi", () => {
  assertEquals(gcdQuery("Before Watchmen: Nite Owl/Dr. Manhattan"), "Before Watchmen: Nite Owl");
  assertEquals(gcdQuery("Saga"), "Saga");
  assertEquals(gcdQuery("X/Y"), "X Y");
});

Deno.test("creditNames / characterNames: GCD künye metni", () => {
  assertEquals(creditNames("Donny Cates (credited); Geoff Shaw [as G.S.]"), ["Donny Cates", "Geoff Shaw"]);
  assertEquals(creditNames("None"), []);
  assertEquals(characterNames("Batman [Bruce Wayne]; Robin [Dick Grayson]; Villains: Joker, Harley Quinn"), [
    "Batman",
    "Robin",
    "Joker",
    "Harley Quinn",
  ]);
});

Deno.test("isoDurationMinutes: Apple Books süreleri", () => {
  assertEquals(isoDurationMinutes("PT21H2M4S"), 1262);
  assertEquals(isoDurationMinutes("PT45M"), 45);
  assertEquals(isoDurationMinutes("P1DT2H"), 1560);
  assertEquals(isoDurationMinutes("garbage"), null);
  assertEquals(isoDurationMinutes(null), null);
});

Deno.test("gcdGenres: GCD hikâye türleri → Türkçe tür", () => {
  assertEquals(gcdGenres("superhero; science fiction"), ["Süper Kahraman", "Bilim Kurgu"]);
  // Büyük harf, boşluk, tekrar ve bilinmeyen tür.
  assertEquals(gcdGenres(" Horror-Suspense ;horror; erotica;"), ["Korku"]);
  assertEquals(gcdGenres("western-frontier, humor"), ["Vahşi Batı", "Komedi"]);
  assertEquals(gcdGenres(""), []);
  assertEquals(gcdGenres(null), []);
});
