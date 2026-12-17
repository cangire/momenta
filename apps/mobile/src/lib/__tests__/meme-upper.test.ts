import { getLocale, memeUpper, setLangPref } from "@/lib/i18n";

jest.mock("@react-native-async-storage/async-storage", () => ({
  setItem: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
}));

describe("memeUpper (uygulama Türkçe)", () => {
  beforeAll(async () => {
    await setLangPref("tr");
    expect(getLocale()).toBe("tr");
  });

  it("İngilizce yazı İngilizce kuralla büyür (İ olmaz)", () => {
    expect(memeUpper("me in the morning")).toBe("ME IN THE MORNING");
    expect(memeUpper("when it is friday")).toBe("WHEN IT IS FRIDAY");
  });

  it("Türkçe yazı Türkçe kuralla büyür", () => {
    expect(memeUpper("istanbul")).toBe("İSTANBUL");
    expect(memeUpper("bir şey diyecektim")).toBe("BİR ŞEY DİYECEKTİM");
    // Türkçe harf varsa İngilizce kelime geçse de Türkçe kural.
    expect(memeUpper("the iş")).toBe("THE İŞ");
  });
});
