import { assertEquals } from "jsr:@std/assert@1";
import { appleBookGenres, appleCover, pickAppleBook } from "./applebooks.ts";

Deno.test("appleBookGenres: Apple tür adları Türkçe türlere, en fazla 3, özel olan önce", () => {
  assertEquals(appleBookGenres(["Sci-Fi & Fantasy", "Books"]), ["Bilim Kurgu", "Fantastik"]);
  assertEquals(appleBookGenres(["Mysteries & Thrillers", "Books", "Detective Novels", "Fiction & Literature"]), [
    "Polisiye",
    "Gerilim",
    "Roman",
  ]);
  assertEquals(appleBookGenres(["Historical Fiction", "Books", "Fiction & Literature"]), ["Tarih", "Roman"]);
  assertEquals(appleBookGenres(["Biographies & Memoirs", "Books"]), ["Biyografi"]);
  assertEquals(appleBookGenres(["Psychology", "Health, Mind & Body", "Self-Improvement"]), [
    "Psikoloji",
    "Kişisel Gelişim",
    "Sağlık",
  ]);
  // Gerçek örnekler (Apple ABD mağazası).
  assertEquals(appleBookGenres(["Philosophy", "Books", "Nonfiction"]), ["Felsefe"]);
  assertEquals(appleBookGenres(["Military History", "Books", "History"]), ["Savaş", "Tarih"]);
  assertEquals(appleBookGenres(["Soccer", "Books", "Sports & Outdoors"]), ["Spor"]);
  assertEquals(appleBookGenres(["Science & Nature", "Books", "Health, Mind & Body", "Psychology"]), [
    "Psikoloji",
    "Bilim",
    "Sağlık",
  ]);
  assertEquals(appleBookGenres(["Social Science", "Books"]), []);
  assertEquals(appleBookGenres(["Books"]), []);
  assertEquals(appleBookGenres(undefined), []);
});

Deno.test("pickAppleBook: başlık + soyadı tutmalı; Türkçe karakter ve yazım farkına dayanıklı", () => {
  const results = [
    { trackName: "Suç ve Ceza (Başka Yazar)", artistName: "Ahmet Yılmaz" },
    { trackName: "Suç ve Ceza", artistName: "Fyodor Mihayloviç Dostoyevski" },
  ];
  assertEquals(
    pickAppleBook(results, "Suc ve Ceza-Cilt 1", "Fyodor Dostoyevsky")?.artistName,
    "Fyodor Mihayloviç Dostoyevski",
  );
  // Yazar tutmuyorsa alınmaz.
  assertEquals(pickAppleBook(results, "Suç ve Ceza", "Tolstoy"), null);
  // Yazar yoksa başlık yeter.
  assertEquals(
    pickAppleBook([{ trackName: "The Enemy Inside", artistName: "X" }], "THE ENEMY INSIDE", null)?.trackName,
    "The Enemy Inside",
  );
  // Başlık tutmuyorsa alınmaz; çok kısa başlıkta eşleştirme yapılmaz.
  assertEquals(
    pickAppleBook([{ trackName: "Başka Kitap", artistName: "Arthur Golden" }], "Memoirs of a Geisha", "Arthur Golden"),
    null,
  );
  assertEquals(pickAppleBook([{ trackName: "It", artistName: "Stephen King" }], "It", "Stephen King"), null);
});

Deno.test("appleCover: 600 piksel, yalnızca https", () => {
  assertEquals(
    appleCover("https://is1-ssl.mzstatic.com/image/thumb/Pub/v4/a/b/c/100x100bb.jpg"),
    "https://is1-ssl.mzstatic.com/image/thumb/Pub/v4/a/b/c/600x600bb.jpg",
  );
  assertEquals(appleCover("http://x/100x100bb.jpg"), null);
  assertEquals(appleCover(undefined), null);
});
