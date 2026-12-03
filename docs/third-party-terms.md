# Dış servislerin şartları: uyulacak kurallar

Her dış API / anahtar için şartlardan çıkan, kodda uyulması gereken kurallar. Yeni bir özellik bir servisin verisini ya
da oynatıcısını kullanıyorsa önce buraya bak. Şart değişirse ya da sağlayıcıdan yanıt gelirse burayı güncelle.

Durum etiketleri: **Uygun** (şartlara göre izinli / izin alındı) · **Bekliyor** (başvuru yapıldı, yanıt yok) ·
**Uygun değil** (ücretli / reklamlı uygulamada kullanılamaz) · **Okunmadı** (şartlar henüz okunmadı).

Uygulama ticari sayılır: üyelik (Creator / Supporter) ve akışta sponsorlu kartlar var.

---

## YouTube (IFrame oynatıcı + YouTube Data API arama)

Durum: **Uygun**, kurallara uyulduğu sürece. Kaynaklar (2026-12-03'te okundu):
[Developer Policies](https://developers.google.com/youtube/terms/developer-policies),
[Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality),
[Player parameters](https://developers.google.com/youtube/player_parameters).

Oynatıcı (`apps/mobile/src/components/youtube-player.tsx`):

- **Önüne hiçbir şey konmaz.** Oynatıcının herhangi bir yerini örten katman, çerçeve, düğme, yazı yok. Kendi
  düğmelerimiz oynatıcı dikdörtgeninin dışında durur.
- **Kırpma yok.** iframe'i kutusundan büyük yapıp üst şeridi (başlık, kanal, bağlantılar) gizlemek yasak
  (`cropChrome` kapalı kalmalı). YouTube'un bağlantıları ve markası görünür, tıklanabilir kalır.
- **Boyut:** görünen alan en az 200×200 pt; denetimler açıksa denetimler sığmalı. 16:9 için önerilen en az 480×270.
- **Yalnızca belgelenmiş parametreler.** `controls`, `fs`, `playsinline`, `autoplay`, `mute`, `cc_*`, `rel` gibi
  belgelenmiş parametreler serbest. Oynatıcının HTML'ine / iframe özniteliklerine elle müdahale edilmez.
  (`modestbranding` artık etkisiz.)
- **Görünmeyen oynatıcı oynatmaz.** Arka plandaki / gizli oynatıcıda ses ya da görüntü oynatmak yasak; aynı ekranda
  aynı anda kendiliğinden oynayan birden fazla oynatıcı olamaz. Sıradaki videoyu önceden yükleyen oynatıcı
  (`standby`) videoyu yalnızca hazırlar (`cueVideoById`), oynatmaz.
- **Kendiliğinden oynatma** ancak oynatıcının yarısından fazlası ekrandayken. Bitince sıradakine geçmek de aynı
  kurala tabi.
- **Referer:** WebView'deki oynatıcı uygulamayı `https://` + paket kimliği ile tanıtır (`baseUrl` ve `origin`:
  `https://app.momenta.mobile`).
- **Video izlemek için ücret yok, ödül yok.** Video izlemeyi üyeliğe bağlamak ya da izleyene puan / rozet vermek yasak.
- **Reklam:** YouTube videosu / verisi olan ekranda sponsorlu kart, reklam satılmaz. Sponsorlu kartlar YouTube kliplerinin
  olduğu listelere girmez.
- **İndirme / önbellek yok:** video ya da ses kaydedilmez, çevrimdışı oynatılmaz. Kesitler YouTube videosuna başlangıç /
  bitiş saniyesi olarak bağlanır, video kopyalanmaz.
- **Hukuki metinler:** gizlilik politikasında YouTube API Hizmetleri, YouTube Hizmet Şartları ve Google Gizlilik
  Politikası bağlantıları var (`constants/legal.json`); Ayarlar → Veri kaynakları'nda YouTube şartları bağlantısı var.

Gri alan:
- **Kısa videolarda (dikey) oynatıcı dokunma almıyor** (kaydırma için `pointerEvents="none"`, `controls=0`). Kurallar
  oynatıcının işlevini "engellemeyi" ve bağlantılarını "devre dışı bırakmayı" yasaklıyor; dokunulamayan oynatıcıda
  YouTube logosu / başlık bağlantısı çalışmıyor. Risk düşük değil. Daha güvenli seçenek: oynatıcı dokunma alsın,
  kaydırma yalnızca videonun dışındaki alanda olsun.
- Data API aramasından gelen veriyi saklama süresi (30 gün kuralı ve istisnaları) bu metinde doğrulanmadı;
  saklanan YouTube verisi eklemeden önce Developer Policies III.E'yi oku.

## TMDB (filmler, diziler)

Durum: **Bekliyor**. 2026-12-03'te ticari kullanım için e-posta gönderildi (taslak: `docs/api-requests.md`).
- TMDB logosu + "This product uses the TMDB API but is not endorsed or certified by TMDB" notu görünür kalmalı
  (Ayarlar → Veri kaynakları).
- 6 aydan eski TMDB verisi silinir (söz verildi): günlük yenileme > 150 gün, silme > 180 gün (pg_cron, PR #155).
  Bu işler kapatılmaz.

## IGDB (oyunlar, Twitch anahtarı)

Durum: **Bekliyor**. 2026-12-03'te e-posta gönderildi. IGDB'ye kaynak olarak atıf yapılır (Veri kaynakları).

## AniList (anime, manga)

Durum: **Bekliyor**, henüz başvurulmadı. Aylık gelir 150 $ altında ücretsiz; "rakip servis" maddesi var. Başvuru
yapılmadan AniList'e yeni bağımlılık eklenmez.

## Apple (iTunes Search / Apple Books / Apple Music)

Durum: **Uygun**. Müzik (PR #159) ve çizgi roman arama / kapak (PR #156) buradan. Apple'ın marka / bağlantı kuralları
geçerli; önizlemeler Apple'ın verdiği adresten oynatılır, kopyalanmaz.

## GCD (Grand Comics Database)

Durum: **Uygun** (künye verisi). Kapak taramaları lisanslı değil, gösterilmez. Hesapla istek sınırı 4000/gün
(`GCD_USERNAME` / `GCD_PASSWORD` sırları).

## Open Library (kitaplar)

Durum: **Uygun**. Google Books kaldırıldı.

## Comic Vine

Durum: **Uygun değil** (yalnızca ticari olmayan kullanım). Kodda kullanılmıyor; `COMIC_VINE_API_KEY` sırrı
silinebilir.

## Deezer

Durum: **Uygun değil** (ticari olmayan; ses yalnızca kendi bileşeniyle). Müzik Apple'a taşındı; eski istemciler yanlış
Deezer önizlemesi çekmesin diye parça kimlikleri negatif.

## Steam, Xbox (OpenXBL), IsThereAnyDeal

Durum: **Okunmadı** (OpenXBL ve IsThereAnyDeal siteleri otomatik okumayı engelliyor). Okunana kadar bu kaynaklarla
yeni özellik eklenmez; okununca buraya işlenir.
