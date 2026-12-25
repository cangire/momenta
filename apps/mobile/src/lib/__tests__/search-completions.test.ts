import { searchCompletions } from "@/lib/search-completions";

it("ortak seri adını bulur; alt başlık, numara ve ek ayrı ad sayılmaz", () => {
  const lotr = [
    ["The Lord of the Rings: The Two Towers", "Yüzüklerin Efendisi: İki Kule"],
    ["Yüzüklerin Efendisi"],
    ["Yüzüklerin Efendisi 1"],
    ["Yüzüklerin Efendisi'nde Yitik Toplumsal Masumiyet"],
    ["Yüzük"],
  ];
  expect(searchCompletions("yüzük", lotr)).toEqual(["Yüzüklerin Efendisi"]);
  // Orijinal adla arayan orijinal adı görür.
  expect(searchCompletions("lord", lotr)).toEqual(["The Lord of the Rings"]);
});

it("birden çok seri en çok paylaşılandan başlar, bağlaçla bitmez", () => {
  expect(
    searchCompletions("star", [
      ["Star Fox"],
      ["Star Wars: Episode II"],
      ["Star Wars: Episode III"],
      ["Star Wars - Rebel Dawn"],
      ["Star Fox Adventures"],
      ["Star Trek"],
    ]),
  ).toEqual(["Star Wars", "Star Fox"]);
  expect(searchCompletions("harry", [["Harry Potter ve Ateş Kadehi"], ["Harry Potter ve Sırlar Odası"]])).toEqual([
    "Harry Potter",
  ]);
});

it("büyük harf ve aksan fark etmez; kesme işareti adın içindeyse kalır", () => {
  expect(searchCompletions("YUZUK", [["Yüzüklerin Efendisi"], ["Yüzüklerin Efendisi 2"]])).toEqual([
    "Yüzüklerin Efendisi",
  ]);
  expect(searchCompletions("assassin", [["Assassin's Creed"], ["Assassin's Creed II"]])).toEqual(["Assassin's Creed"]);
});

it("ortak ad yoksa ilk eserin adı; yazılan zaten tamsa ya da uzun ad yarım kalacaksa önerilmez", () => {
  expect(searchCompletions("incep", [["Inception"], ["Inceptionism"]])).toEqual(["Inception"]);
  expect(searchCompletions("inception", [["Inception"]])).toEqual([]);
  expect(searchCompletions("bir", [["Bir iki üç dört beş altı yedi sekiz"]])).toEqual([]);
  expect(searchCompletions("a", [["Ab"], ["Ab 2"]])).toEqual([]);
});
