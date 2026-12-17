import { assertEquals } from "jsr:@std/assert@1";
import { languageOptions, parseLanguage } from "./discover-language.ts";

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
