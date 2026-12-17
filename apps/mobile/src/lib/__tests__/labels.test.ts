import { setLangPref } from "@/lib/i18n";
import { creationLinkError, libraryStatusLabel, mediaTypeLabels, typeLabelOf, shortProvider } from "@/lib/labels";

afterEach(() => setLangPref("tr"));

describe("libraryStatusLabel", () => {
  it("türe göre fiil", () => {
    expect(libraryStatusLabel("movie", "completed")).toBe("İzledim");
    expect(libraryStatusLabel("game", "in_progress")).toBe("Oynuyorum");
    expect(libraryStatusLabel("book", "planned")).toBe("Okuyacağım");
  });
  it("YouTube kanalında takip dili", () => {
    expect(libraryStatusLabel("youtube", "in_progress", "channel")).toBe("Takip ediyorum");
    expect(libraryStatusLabel("youtube", "in_progress")).toBe("İzliyorum");
  });
  it("seçili dil İngilizceyse İngilizce", async () => {
    await setLangPref("en");
    expect(libraryStatusLabel("music", "completed")).toBe("Listened");
    expect(mediaTypeLabels().movie).not.toBe("");
  });
});

describe("typeLabelOf", () => {
  it("alt etiket varsa onu, yoksa tür adını kullanır", () => {
    expect(typeLabelOf({ type: "manga", readFormat: "manhwa" })).toBe("Manhwa");
    expect(typeLabelOf({ type: "movie" })).toBe(mediaTypeLabels().movie);
  });
});

describe("creationLinkError", () => {
  it("geçerli bağlantıda null", () => {
    expect(creationLinkError("film", "https://youtu.be/x")).toBeNull();
  });
  it("seçili dilde hata metni döner", async () => {
    expect(creationLinkError("film", "http://youtube.com/x")).toBe("Bağlantı https:// ile başlamalı.");
    await setLangPref("en");
    expect(creationLinkError("film", "http://youtube.com/x")).toBe("The link must start with https://.");
  });
});

it("shortProvider: platform adları kartta kısa", () => {
  expect(shortProvider("Amazon Prime Video")).toBe("Prime Video");
  expect(shortProvider("Disney Plus")).toBe("Disney+");
  expect(shortProvider("Apple TV")).toBe("Apple TV+");
  expect(shortProvider("TOD TV")).toBe("TOD");
  expect(shortProvider("Exxen")).toBe("Exxen");
});
