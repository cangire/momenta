import { assertEquals } from "jsr:@std/assert@1";
import { isoToMarc, languageOptions, marcToIso, parseLanguage } from "./discover-language.ts";

Deno.test("parseLanguage: yalnızca iki harfli küçük kod", () => {
  assertEquals(parseLanguage("tr"), "tr");
  assertEquals(parseLanguage("TR"), null);
  assertEquals(parseLanguage("tr'; drop"), null);
  assertEquals(parseLanguage(5), null);
});

Deno.test("languageOptions: az içerikli diller elenir; Türkçe ve İngilizce önde", () => {
  const rows = [
    ...Array(10).fill({ language: "en" }),
    ...Array(4).fill({ language: "es" }),
    ...Array(3).fill({ language: "tr" }),
    ...Array(2).fill({ language: "fr" }),
    { language: null },
    { language: "xx-yy" },
  ];
  assertEquals(languageOptions(rows), ["tr", "en", "es"]);
  assertEquals(languageOptions([]), []);
});

Deno.test("languageOptions: kitapta baskı dilleri (MARC) iki harfe çevrilir, satır başına bir kez sayılır", () => {
  const rows = [
    { languages: ["eng", "tur", "eng"] },
    { languages: ["tur", "ger"] },
    { languages: ["tur", "ger", "xxx"] },
    { languages: ["eng", "ger"] },
    { languages: null },
  ];
  assertEquals(languageOptions(rows), ["tr", "de"]);
  assertEquals(languageOptions(rows, 2), ["tr", "en", "de"]);
});

Deno.test("marcToIso / isoToMarc", () => {
  assertEquals([marcToIso("tur"), marcToIso("ger"), marcToIso("xxx")], ["tr", "de", null]);
  assertEquals([isoToMarc("tr"), isoToMarc("zh"), isoToMarc("xx")], ["tur", "chi", null]);
});
