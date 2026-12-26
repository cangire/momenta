import { assertEquals } from "jsr:@std/assert@1";
import { type Sale, saleNotice, shouldNotifySale } from "./sale-notice.ts";

const NOW = Date.parse("2026-12-26T06:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const state = (discount_percent: number, sale_cut: number | null = null, days: number | null = null) => ({
  discount_percent,
  sale_cut,
  sale_notified_at: days === null ? null : ago(days),
});

Deno.test("yeni indirim bildirilir, ilk kayıt ve indirimsiz fiyat bildirilmez", () => {
  assertEquals(shouldNotifySale(state(0), 30, NOW), true);
  assertEquals(shouldNotifySale(undefined, 30, NOW), false);
  assertEquals(shouldNotifySale(state(30, 30, 1), 0, NOW), false);
});

Deno.test("süren indirim yeniden bildirilmez, ne kadar sürerse sürsün", () => {
  for (const days of [1, 7, 29, 31, 90]) assertEquals(shouldNotifySale(state(45, 45, days), 45, NOW), false);
  // Takipten önce başlamış indirim.
  assertEquals(shouldNotifySale(state(45), 45, NOW), false);
});

Deno.test("mağaza değişince birkaç puan oynayan oran bildirilmez, belirgin büyüyen bildirilir", () => {
  assertEquals(shouldNotifySale(state(55, 60, 5), 60, NOW), false);
  assertEquals(shouldNotifySale(state(55, 55, 5), 60, NOW), false);
  assertEquals(shouldNotifySale(state(43, 43, 5), 72, NOW), true);
});

Deno.test("kısa arayla biten ve yeniden başlayan indirim susar, bir ay sonra yeniden bildirilir", () => {
  assertEquals(shouldNotifySale(state(0, 60, 10), 60, NOW), false);
  assertEquals(shouldNotifySale(state(0, 60, 10), 75, NOW), true);
  assertEquals(shouldNotifySale(state(0, 60, 40), 50, NOW), true);
});

const sale = (title: string, cut: number, allTimeLow = false): Sale => ({
  mediaId: title,
  title,
  shop: "Steam",
  cut,
  final: 16200,
  currency: "TRY",
  allTimeLow,
});

Deno.test("tek oyun kendi sayfasına, çok oyun tek bildirimde ana sayfaya gider", () => {
  const one = saleNotice([sale("Megabonk", 45, true)], "tr");
  assertEquals([one.title, one.url], ["Megabonk", "/media/Megabonk"]);
  assertEquals(one.body.startsWith("Steam'da %45 indirimde: "), true);
  assertEquals(one.body.endsWith("gördüğümüz en düşük fiyat"), true);
  const many = [sale("A", 10), sale("B", 80), sale("C", 30), sale("D", 50), sale("E", 20)];
  assertEquals(saleNotice(many, "tr"), {
    title: "İstek listende 5 oyun indirimde",
    body: "B %80, D %50, C %30 ve 2 oyun daha",
    url: "/",
  });
  assertEquals(saleNotice(many.slice(0, 2), "en").body, "B 80%, A 10%");
});
