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
