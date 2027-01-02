---
name: momenta-ux
description: "Momenta'nın arayüz ve ürün kararları: hızlı işlemler (basılı tutma menüleri), adlandırma, toplu işlemler, akış ve yorum davranışları. Yeni ekran, düğme ya da menü tasarlamadan önce oku."
---

# Hızlı işlemler: basılı tutma menüsü

- Kullanıcı sık yapılan işler için sayfaya girmek zorunda kalmamalı. Bir kartın sayfasındaki eylemler (durum,
  paylaş, düzenle, sil, sabitle, yıldızla…) karta **basılı tutunca** açılan menüye de konur.
- Ortak parçalar: `ActionMenu` (alt pencere; sistem Alert'i Android'de 3 seçenekle sınırlı), `useEntryMenu`
  (eser / anlık / GIF), `useMediaMenu` (başlıklar: durum, bıraktım, listeye ekle, kütüphaneden çıkar).
  Yeni yer eklerken bunları kullan, yeni menü yazma. `delayLongPress={350}`.
- Ekrana özgü seçenekler `open(target, extra)` ile en sona eklenir (ör. aramada "Birden çok seç").
- Menü değişiklik yapınca `onChanged` ile liste yenilenir (sürüm sayacı ya da `load`).
- Menüye dar kalan işler (puan verme, uzun formlar) detay sayfasında kalır.
- Silme her zaman onay ister; belirsizse (aynı kutuda birden çok paylaşım) menüde silme gösterilmez.

# Toplu işlemler

- Toplu seçimde her tür için ortak, geniş adlar: **Sonra / Başladım / Bitirdim** (türe özgü "İzledim / Okudum"
  karışık seçimde yanlış olur).
- Toplu kayıt kullanıcının var olan bilgisini ezmez: sahiplik ve puan korunur.

# Adlandırma

- Yeni özelliğe ad koymadan önce uygulamada aynı ya da benzer adın kullanılıp kullanılmadığına bak
  (ör. "Öne çıkar" ücretli sponsorlu panel → profil özelliği "Profiline sabitle" oldu).
- Kullanıcıya görünen her metin `tr` ve `en` yerelleştirmesinde; sayılı metinler `{ one, other }`.

# Eser sayfası

- Sıra, yapılma sıklığına göredir: durum düğmeleri, bölüm / sayfa takibi, puan, sonra isteğe bağlı sorular. Bitince
  puan en üste çıkar. Bir kez seçilen isteğe bağlı bilgi (ör. platform) tek satıra iner.

# Ayarlar

- `settings` yalnızca kategorileri gösterir. Yeni ayar ait olduğu kategoriye (`components/settings/`) eklenir; ilk
  sayfaya satır eklenmez.
- Metinlerde ve belgelerde yol kategorisiyle yazılır: "Ayarlar → Yardım → Geri bildirim gönder".

# Akış ve yorumlar

- Kart altındaki önizlemede yalnızca gönderiye yapılmış üst düzey yorumlar (son 2); cevaplar önizlemede yok,
  bağlamdan kopuk görünür.
- Yorumlara tek seviye cevap; cevaba cevap üst yoruma gider, başına @kullanıcı eklenir.
- Kartlardaki sayılar (beğeni, yorum, yeniden gönderi) ekrana her dönüldüğünde yenilenir.
- Kendi paylaşımını yeniden gönderemezsin: düğme soluk, basınca neden olduğu söylenir. Durum metni net:
  "Yeniden gönderdin · N".
- Spoiler: içeriği bitirmemiş olana spoilerli yorum gizli gelir; kendi yorumun gizlenmez.

# Profil

- Eserler (kullanıcının emeği) anlık / GIF'lerden önce ve ayrı bölümde; bir eser profilde sabitlenebilir.
