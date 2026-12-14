import { genreLabel } from "@/lib/genres";
import * as i18n from "@/lib/i18n";

describe("genreLabel", () => {
  afterEach(() => jest.restoreAllMocks());

  it("Türkçede adı olduğu gibi döner", () => {
    jest.spyOn(i18n, "getLocale").mockReturnValue("tr");
    expect(genreLabel("Gündelik")).toBe("Gündelik");
  });

  it("İngilizcede Steam'den gelen oyun türleri çevrilir", () => {
    jest.spyOn(i18n, "getLocale").mockReturnValue("en");
    expect(genreLabel("Gündelik")).toBe("Casual");
    expect(genreLabel("Rol Yapma")).toBe("Role-playing");
    expect(genreLabel("Bağımsız")).toBe("Indie");
  });
});

// Uygulama tsconfig'inde Node tipleri yok: yalnızca gereken kadarı.
declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require("fs") as { readFileSync(p: string, enc: "utf8"): string };

/** Sunucudaki bir eşleştirme tablosunun (const X: Record<string, string> = {...}) Türkçe değerleri. */
function serverGenres(file: string, table: string): string[] {
  const src = readFileSync(`${__dirname}/../../../../../supabase/functions/_shared/${file}`, "utf8");
  const body = src.slice(src.indexOf(`const ${table}`), src.indexOf("};", src.indexOf(`const ${table}`)));
  return [...new Set([...body.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]))];
}
/** İngilizcede de aynı yazılan adlar. */
const SAME_IN_EN = new Set(["Fitness", "Pop", "Rock", "Hip-Hop"]);

it.each([
  ["comics.ts", "GCD_GENRES"],
  ["youtube.ts", "YT_TOPICS"],
])("%s %s: her Türkçe türün İngilizce karşılığı var", (file, table) => {
  jest.spyOn(i18n, "getLocale").mockReturnValue("en");
  const names = serverGenres(file, table);
  expect(names.length).toBeGreaterThan(10);
  expect(names.filter((g) => !SAME_IN_EN.has(g) && genreLabel(g) === g)).toEqual([]);
});
