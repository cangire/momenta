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
  Politikası bağlantıları var (`constants/legal.json`); Ayarlar → Yasal → Veri kaynakları'nda YouTube şartları bağlantısı var.

- **Oynatıcı her zaman dokunma alır,** denetimler her videoda açık (kısa videolar dahil). Kaydırma yalnızca videonun
  dışındaki alandan: videonun etrafında başparmak sığacak boşluk bırakılır, oynatıcıya `pointerEvents="none"`
  verilmez (işlevini / bağlantılarını engellemek yasak).

- **Saklama en fazla 30 gün** (Developer Policies): kütüphanedeki kanal / oynatma listesi kayıtları 25 günü geçince
  günlük `youtube-refresh` ile yenilenir (`metadata.yt_fetched_at`); yenilenemeyenlerin ayrıntıları (kapak, açıklama,
  abone sayısı) 30. günde `youtube_purge_stale()` ile silinir, kimlik ve başlık kalır. Sahne önbelleği
  (`scene_videos`) 7 günde yenilenir, 30 günü geçen silinir; arama önbelleği (`home_cache` `yt_search:*`) 24 saat,
  2 günü geçen silinir. Yeni bir YouTube verisi saklanacaksa bu işlere eklenir.
- **Takvimde "Bugün gelenler"** (`day-releases`): elle seçilmiş bilinen kanalların (`KNOWN_CHANNELS`) bilgileri haftada
  bir yenilenir (kanal başına 1 birim, `home_cache` `yt_popular:TR`). Son videolarının adı RSS'ten okunur (kota
  harcamaz), `home_cache` `day_releases:*` içinde 3-12 saat, en fazla 7 gün durur. Video değil kanal eklenir; görsel
  kanalın kapağı.
- **Kota:** günde 10.000 birim, arama 100 birim. Sahne araması kişi başı günde 12, herkes için toplam 50. Artış
  başvurusu taslağı: `docs/youtube-quota-request.md`.

## TMDB (filmler, diziler)

Durum: **Bekliyor**. 2026-12-03'te ticari kullanım için e-posta gönderildi (taslak: `docs/api-requests.md`).
- TMDB logosu + "This product uses the TMDB API but is not endorsed or certified by TMDB" notu görünür kalmalı
  (Ayarlar → Yasal → Veri kaynakları).
- 6 aydan eski TMDB verisi silinir (söz verildi): günlük yenileme > 150 gün, silme > 180 gün (pg_cron, PR #155).
  Bu işler kapatılmaz.

## IGDB (oyunlar, Twitch anahtarı)

Durum: **Bekliyor (bekleme listesinde), devam edilebilir**. 2026-12-03'te e-posta gönderildi; 2026-12-04'te IGDB/Twitch
yanıtladı: yeni ortaklık başvuruları geçici olarak durduruldu, en geç Ocak'ta açılacak; bekleme listesine alındık ve
"planladığınız gibi devam edin" dendi. Ortaklık şartları (ücretsiz):
- Ticari kullanım, üyelik ve sponsorlu içerikle gelir serbest. IGDB verisi olduğu gibi satılamaz / dağıtılamaz (kendi
  API'miz, MCP, veri dışa aktarımı vb. yok).
- Veriyi ve kapakları sunucuda saklamak, önbelleğe almak, çevirmek serbest; ortaklık biterse silme şartı yok (atıf
  sürdükçe).
- Tek Client ID ile kendi sunucumuzdan herkese hizmet uygun; Client ID / gizli anahtar asla istemciye çıkmamalı
  (yalnızca `_shared/igdb.ts`, sırlarda).
- Kullanıcıya görünür, kolay erişilen IGDB.com atfı (logo şart değil): Ayarlar → Yasal → Veri kaynakları'nda bağlantılı
  "IGDB" satırı ve oyun sayfasında "oyun bilgileri IGDB'den" var. "Game data provided by IGDB" + bağlantı onaylandı.
- Hız sınırı 4 istek/sn; ortaklıkla toplu veri dökümleri (data dumps) açılır.
- Üçüncü taraf hakları (ör. kapaklardaki telif) IGDB lisanslamaz; sorumluluk bizde.

## AniList (anime, manga)

Durum: **Bekliyor**, henüz başvurulmadı (karar 2026-12-04). Canlıda kullanılıyor (`_shared/anilist.ts`: arama, detay,
keşfet, Yakında). Aylık gelir 150 $ altındayken ücretsiz; "rakip servis" maddesi var.
- Gelir aylık 150 $'a yaklaşınca başvurulur (o sırada bekleyen diğer başvurularla birlikte).
- 2026-12-26 kararı (kullanıcı): gelir yokken yeni sorgu eklenebilir; ilk örnek takvimdeki "o gün çıkanlar" (haftalık yayın
  takvimi, 12 saat önbellek). Gelir 150 $'a yaklaşınca başvuru yapılır ve bu kullanımlar başvuruda yazılır.
- Önceki kural (2026-12-04): başvuru yapılana kadar AniList'e yeni bağımlılık eklenmez. Mevcut sorgu tiplerinin yeni türlere genişletilmesi
  bunun dışında (karar 2026-12-17): ör. Yakında rafına manga / novel (anime rafıyla aynı sorgu, 12 saat önbellek).

## Apple (iTunes Search / Apple Books / Apple Music)

Durum: **Uygun**. Müzik (PR #159) ve çizgi roman arama / kapak (PR #156) buradan. Apple'ın marka / bağlantı kuralları
geçerli; önizlemeler Apple'ın verdiği adresten oynatılır, kopyalanmaz.

## Spotify ve YouTube Music'e liste aktarma

Durum: **Hesap bağlama yok** (son okuma: 2026-12-25). Çalma listesi "Sanatçı - Şarkı" satırları olarak paylaşılır;
hiçbir hesaba bağlanılmaz, dışarıya istek atılmaz. Tek tek açma, iki uygulamanın aramasına giden düz bağlantıdır
(logo kullanılmaz; Apple kapak ve önizlemesiyle yan yana konmaz).

- **Spotify Web API:** geliştirme kipinde uygulama başına en çok 5 kullanıcı; genişletilmiş erişim şirket başvurusu ve
  inceleme istiyor.
- **YouTube Data API:** listeye şarkı eklemek 50 birim, günlük varsayılan kota 10.000: bütün kullanıcılar için günde
  ~200 şarkı.
- **TuneMyMusic / Soundiiz:** metinden liste kuruyorlar ama uygulamadan bağlantı verilmez: TuneMyMusic şartlarında
  üçüncü taraf site geliştirmede kullanılamayacağı yazıyor, uygulamadan bağlantı için izin belirtilmemiş.

## GCD (Grand Comics Database)

Durum: **Uygun** (künye verisi). Kapak taramaları lisanslı değil, gösterilmez. Hesapla istek sınırı 4000/gün
(`GCD_USERNAME` / `GCD_PASSWORD` sırları).

## Open Library (kitaplar)

Durum: **Uygun, sınırlarla** (son okuma: 2026-12-22). Google Books kaldırıldı.

- **Kapaklar kendi adreslerinden gösterilir:** Covers API sayfası, herkese açık sayfalarda `src` adresinin
  `covers.openlibrary.org` olmasını istiyor; toplu indirme ve tarama yasak. İzin alınmadan kapaklar kendi
  adresimizden / önbelleğimizden sunulmaz (cihazdaki önbellek kalır). Kapaklar archive.org'dan geldiği için bazen
  20-45 sn sürüyor (2026-12-22 ölçümü): `PosterImage` kapak gelene kadar kitabın adını gösterir.
- **Ticari kullanım:** API sayfası (14.12.2026) "yüksek trafikli ticari hizmetlerin arka ucu" olmamasını istiyor ve
  uygulamayı kaydettirmeyi öneriyor. Şu anki trafik düşük; büyümeden önce openlibrary@archive.org'a yazılmalı.

- **Kitap aktarma** (Goodreads / StoryGraph dosyası, `video-match`): 25 kitap için ISBN'ler tek istekte, eserler tek
  istekte; bulunamayanlar ad + yazarla ikişer ikişer. Kullanıcı başına en çok 1000 kitap. Goodreads / StoryGraph'a
  bağlanılmaz: kullanıcı kendi indirdiği dosyayı seçer; yorumlar okunmaz.
- **İstekler:** tanıtıcı User-Agent ile (`Momenta/1.0 (site)`, kişisel bilgi yok). Gece işi `book-details` eksik tür /
  puanı doldurur: gecede en çok 80 eser (eser başına 2 istek), 2'li gruplar ve 1,4 sn aralıkla; her kitap 60 günde bir.
- **İstek sınırı:** iTunes Search IP başına dakikada ~20 istek; aşınca 403. Aramalar `_shared/itunes-gate.ts`
  üzerinden: önbellekli (müzik 6 saat, diğerleri 24 saat; bir haftada silinir), 403 / 429 gelince 1 dk ara verilir,
  o sırada katalogdaki kayıtlar gösterilir. Şarkı + albüm + sanatçı tek istekte sorulur.
- **Apple Books yedeği:** Open Library'den tür / kapak gelmeyen kitaplar gece `book-details` "apple" adımında Apple
  Books'ta aranır (önce TR, sonra ABD mağazası; gecede 15 kitap, istekler arası 3 sn: iTunes dakikada ~20 istek).
  Yalnızca tür (Türkçe türlere eşlenir) ve eksikse kapak alınır; kapak Apple'ın verdiği adresten gösterilir.

- **Yanıt (2026-12-28):** kapakları kendi alan adımızdan sunma ve ücretli üyelik sorularına tek tek onay vermiyorlar;
  genel kurallara yönlendirdiler. Kurallar: yanıtlar önbelleğe alınabilir; yoğun trafikli ticari hizmetin arka ucu
  olarak kullanılamaz; toplu veri için aylık dökümler; User-Agent'ta uygulama adı **ve e-posta** varsa saniyede 3,
  yoksa 1 istek. Kapak kopyası için açık izin sayılmaz: kapaklar kendi adreslerinden yüklenmeye devam eder.
- User-Agent'ta destek adresi var (2026-12-31, `openlibrary.ts`): sınır saniyede 3 istek; `book-details` buna uyar.

## Kitap yayınevleri (kapak ve tanıtım bilgisi)

Durum: **Bekliyor**. 2026-12-24'te yazıldı; açık kapak izni veren yok, hiçbir yayınevinin kapağı alınmıyor.

- **İş Bankası Kültür Yayınları (2026-12-28):** kitap içeriği paylaşılmadan tanıtım yapmak ve konusunu anlatmak izne
  tabi değil; kaynak göstererek, kitabı oranla çok kısa alıntı genel olarak sakıncasız; eser sahiplerinin manevi hakları
  korunmalı. Kapak görseli ve sunucumuzda kopya tutma sorusu yanıtlanmadı: kapak için izin sayılmaz.

## Comic Vine

Durum: **Uygun değil** (yalnızca ticari olmayan kullanım). Kodda kullanılmıyor; `COMIC_VINE_API_KEY` sırrı
silinebilir.

## Deezer

Durum: **Uygun değil** (ticari olmayan; ses yalnızca kendi bileşeniyle). Müzik Apple'a taşındı; eski istemciler yanlış
Deezer önizlemesi çekmesin diye parça kimlikleri negatif.

## Steam (Steam Web API + mağaza)

Durum: **Uygun**, kurallara uyulduğu sürece. Kaynak: [Steam Web API Terms of Use](https://steamcommunity.com/dev/apiterms)
(2026-12-04'te okundu; metin 2010 tarihli). Ticari kullanımı yasaklamıyor; Valve erişimi her an kesebilir.

- **Anahtar gizli:** `STEAM_WEB_API_KEY` yalnızca sunucuda (edge function sırrı), uygulamaya / istemciye girmez,
  kimseyle paylaşılmaz.
- **Sınır:** günde 100.000 Web API çağrısı.
- **Yalnızca kullanıcı isteyince:** bir kişinin Steam verisi (profil, kütüphane, oynama süresi, istek listesi) ancak
  hesabını kendisi bağladıktan sonra çekilir. Steam şifresi görülmez / saklanmaz (OpenID ile giriş).
- **Gizlilik politikası:** saklanan Steam verisi ve saklandığı ülkeler gizlilik politikasında yazılı kalmalı
  (bağlı hesaplar maddesi + KVKK yurt dışı aktarım). Bağlantı kaldırılınca Steam kimliği silinir (`unlinkSteam`);
  içe aktarılan oyunlar kullanıcının kütüphanesinde kalır, hesap silinince hepsi silinir.
- **Markalaşma:** Valve / Steam onayı ya da ortaklığı ima edilmez; Veri kaynakları'nda "bağlı değiliz" notu var.
  Steam verisi başka bir kaynaktanmış gibi gösterilmez. Steam verisi istenmeyen pazarlama (e-posta, bildirim) için
  kullanılmaz; sponsorlu kartlar Steam tarafından desteklendiğini ima etmez.
- **Erişim kesilirse** bütün Steam verisi silinir.
- **İnceleme özeti** (`api.steampowered.com/IUserReviewsService/GetAppReviews`, anahtarsız, Web API şartları
  kapsamında): oyunlarda yalnızca toplam olumlu / toplam inceleme sayısı okunur ve saklanır (`metadata.steam_reviews`);
  tek tek incelemeler ve yazarları okunmaz / saklanmaz. Gece işi `steam-reviews` günde en çok 200 istek atar, her oyun
  30 günde bir yenilenir. Aynı iş türü / yılı eksik oyunlarda mağaza uç noktasından da okur: gecede en çok
  80 istek, sıralı ve 400 ms aralıkla; yalnızca eksik tür ve yıl yazılır. "Steam" adıyla gösterilir, başka bir kaynağın puanıymış gibi sunulmaz.
- **Mağaza uç noktası** (`store.steampowered.com/api/appdetails`, fiyat yedeği, `price-watch` ve `_shared/steam.ts`)
  bu şartların kapsamında değil, belgesiz; istek sınırı yazılı değil. Yalnızca herkese açık fiyat okunur, toplu istek
  küçük tutulur; ana fiyat kaynağı IsThereAnyDeal.

## IsThereAnyDeal (oyun fiyat karşılaştırması)

Durum: **Uygun**, bir soru açık. Kaynak: [API Terms of Service](https://github.com/IsThereAnyDeal/API/blob/master/TERMS_OF_SERVICE.md)
(2026-12-04'te okundu). Herkese açık uygulamada ticari kullanım serbest; ITAD erişimi her an kesebilir.

- **Veri değiştirilmez:** ITAD'ın verdiği mağaza bağlantıları (ortaklık etiketli) olduğu gibi kullanılır, fiyatlar
  değiştirilmez. Verinin bir kısmını kullanmak ve kendi kaynaklarımızla zenginleştirmek serbest (Steam fiyat yedeği,
  aynı mağazanın bölge sürümlerinden yalnızca en ucuzunu göstermek).
- **Atıf (önerilen):** fiyat kutusunda "IsThereAnyDeal" yazıyor (`storePrices.source`), Veri kaynakları'nda da var.
- **Ortaklık ima edilmez** (Veri kaynakları alt notu).
- **Rakip olmamak:** ITAD'ın ya da projelerinin rakibi sayılabilecek bir uygulama yapılmaz, rakibine yardım edilmez.
  Momenta'nın asıl işi fiyat takibi değil; ama istek listesindeki oyunlar için indirim bildirimi (`price-watch`) ITAD'ın
  Waitlist özelliğine benziyor. **Açık soru:** bunun sorun olmadığını api@isthereanydeal.com'a yazıp teyit et
  (taslak: `docs/api-requests.md`). Yanıt gelene kadar fiyat özelliği büyütülmez (ayrı fiyat sayfası, fiyat geçmişi
  grafiği, mağaza bazlı uyarılar yok).
- **Sınır:** doğrulanmış e-postalı hesapta 5 dakikada 1000 istek; önbellek kullanılır, sınır zorlanmaz. Fiyatlar
  toplu (200'lük) istenir, kimlik aramaları günlük işte sınırlı (`LOOKUP_LIMIT`).

## Xbox (OpenXBL)

Durum: **Okunamadı, açık tutuluyor** (karar 2026-12-04). OpenXBL, Xbox Live'a resmî olmayan bir aracı. Şartlar sayfası
Cloudflare'le engelli, VPN ile de "bulunamadı" dönüyor. Kullanıcının kararı: Xbox bağlama açık kalır; OpenXBL ya da
Microsoft'tan istek / uyarı gelirse kapatılır.
- Kapatmak gerekirse: "Xbox bağla" seçeneği gizlenir, `xbox-*` fonksiyonları durdurulur, `linked_accounts`'taki Xbox
  kayıtları silinir. İçe aktarılmış oyunlar kullanıcının kütüphanesinde kalır.
- Belgedeki sınırlar: OpenXBL plan sınırı + Microsoft'un kullanıcı başına sınırları (ör. profil 10 istek / 15 sn,
  30 / 300 sn). 429 gelirse `Retry-After` beklenir.
- Xbox ile yeni özellik eklenmez; Veri kaynakları'ndaki "Microsoft ile bağlı değiliz" notu kalır.

## KLIPY (GIF / çıkartma)

Durum: **Uygun**, Production erişimi onaylandı (aynı anahtar, ~2026-12-07). Kaynaklar (2026-12-04'te okundu):
[Integration Requirements](https://docs.klipy.com/integration-requirements),
[Attribution](https://docs.klipy.com/attribution), [GIF API](https://docs.klipy.com/gifs-api/gifs-trending-api),
[Terms of Service](https://klipy.com/support/terms-services). "KLIPY API Terms" bağlantısı (docs.klipy.com/api-terms)
aynı belge sitesine çıkıyor; şartlar Integration Requirements ile aynı. Attribution Guideline (Klipy'nin gönderdiği
sunum) da okundu.
Kod: `apps/mobile/src/lib/klipy.ts`, `src/components/klipy-grid.tsx`, `src/components/chat-gif.tsx`,
`src/app/(app)/gifs.tsx`.

- **İstekler cihazdan gider:** API istekleri ve medya yüklemeleri kullanıcının uygulamasından doğrudan yapılır; kendi
  sunucumuzdan aracılık (proxy), önbellek ya da CDN yazılı onay olmadan **yasak**. Bu yüzden anahtar uygulamada
  (`EXPO_PUBLIC_KLIPY_KEY`: yerelde `apps/mobile/.env`, EAS derlemelerinde proje ortam değişkeni; üç ortamda da
  tanımlı). Anahtar yoksa GIF özellikleri gizlenir (`klipyAvailable`). Sunucudaki `KLIPY_API_KEY` sırrı şimdilik
  kullanılmıyor.
- **Medya kopyalanmaz:** Klipy'nin verdiği medya adresleri olduğu gibi kullanılır (parametre değiştirilmez); dosya
  indirilip saklanmaz, yeniden barındırılmaz. Memede yalnızca adres ve `scene = klipy:<slug>` saklanır.
  `moderate-meme` bu yüzden Klipy görselini indirmez, yalnızca yazıyı denetler.
- **GIF düz gösterilir (KLIPY yanıtı, 2026-12-23):** standart entegrasyon izinli; GIF'in üstüne yazı, çıkartma ya da
  ses eklemek **izinli değil** (özel ortaklık ister, beklenen aylık kullanım sorulur). Uygulamada kapalı: editörde
  katman ve ses araçları yok, eski paylaşımlardaki katman ve ses gösterilmez (`lib/meme-audio.ts`), sunucu yeni kaydı
  reddeder (`memes_klipy_plain`). Kullanıcının yorumu GIF'in dışındaki şeritte durur:
  **KLIPY onayladı (2026-12-25)**, şart: yorum GIF'i ve atfı değiştirmez, örtmez.
- **"Sen de yap"** (aynı GIF'le yeni gönderi) izinli (KLIPY, 2026-12-17): GIF orijinal adresinden değişmeden yüklenir,
  atıf kalır. GIF'ten yeni dosya üretmek (kırpma, birleştirme, yeniden kodlama) **yasak**.
- **Sıra ve karışım:** trend ve arama sonuçları Klipy'nin sırasıyla, araya başka kaynak katılmadan, ayrı bir ızgarada
  gösterilir. Filtreleme yalnızca Partner Panel'den (anahtar kelime / arama engeli, içerik kaldırma).
- **Hazır konular (2026-12-25):** arama kutusunun altındaki düğmeler Klipy'nin kendi aramasını çağırır, sonuçlar
  süzülmez ve sırası değişmez. Belgelerde kategorilerin düğme / filtre / sekme olarak gösterilebileceği yazıyor
  ([Categories API](https://docs.klipy.com/gifs-api/gifs-categories-api)); adlar yalnızca İngilizce geldiği için bizde.
- **Atıf:** Klipy Attribution Guideline'a göre (Production onayı için şart sayılıyor):
  - Zorunlu: arama kutusunun yer tutucusu **"Search KLIPY"** (çevrilmez, KLIPY büyük harf).
  - Önerilen, ekli: seçici açıkken arama kutusunda "Powered by KLIPY" logosu (`PoweredByKlipy`).
  - Önerilen, ekli: gönderilen GIF / çıkartmanın (sohbet ve akıştaki Klipy memeleri) sol alt köşesinde yarı saydam
    beyaz "KLIPY" filigranı (`KlipyWatermark`). Görsele basılmaz, üstünde durur.
  - Logolar Klipy'nin resmî marka dosyalarından: `apps/mobile/assets/klipy/`.
- **Yorumlarda (2026-12-23):** belgelerde GIF'in nerede gösterileceğine dair sınır yok; yorumlarda sohbetteki gibi
  değiştirilmeden, KLIPY adresinden ve filigranla gösterilir. Mesaja tepki olarak çıkartma da (2026-12-26) aynı kurala
  uyar: balonun altında küçük boyda, GIF'in üstüne binmeden. Şikâyet incelemesi KLIPY görselini sunucudan indirmez.
- **İçerik filtresi:** `content_filter=high`. Uygunsuz içerik support@klipy.com'a ya da Report API ile bildirilir.
- **customer_id:** kullanıcı başına sabit, kişisel veri içermeyen kod (`klipyCustomerId`: hesap kimliğinin özeti).
- **Paylaşım bildirimi:** GIF paylaşılınca `POST /gifs/share/{slug}` (`klipyShared`), aramadan geldiyse `q` ile.
- **Reklam:** Ads API isteğe bağlı, şu an kapalı (Partner Panel'deki anahtar ayarı). Açılırsa gizlilik etiketleri,
  ATT ve gizlilik politikası güncellenmeli.
- **Sınır:** test anahtarı saatte 100 istek (tüm kullanıcılar için toplam). Yayından önce Partner Panel'den
  Production erişimi istenmeli (sınırsız).
- **Ticari kullanım:** uygulama içi entegrasyon için ayrıca kısıt görülmedi (genel ToS'taki "kişisel / ticari olmayan"
  maddesi klipy.com sitesini kullananlar için). Açık soru olursa developers@klipy.com.

## ML Kit (Android'de arka plan silme)

Durum: **Uygun**; Android sürümü mağazaya gitmeden Play Veri güvenliği formu güncellenmeli. Kaynaklar (2026-12-24'te okundu):
[Subject segmentation](https://developers.google.com/ml-kit/vision/subject-segmentation/android),
[Data disclosure](https://developers.google.com/ml-kit/android-data-disclosure),
[Terms](https://developers.google.com/ml-kit/terms) (atıf yaptığı genel Google API şartları ayrıca okunmadı).
Kod: `apps/mobile/modules/momenta-cutout`, `src/lib/cutout.ts`. iPhone'da ML Kit yok: Apple Vision, veri gitmez.

- **Fotoğraf ve sonuç Google'a gitmez;** işlem telefonda yapılır. Model Google Play Hizmetleri'yle iner.
- **Teknik ölçümler gider:** cihaz ve uygulama bilgisi, kurulum kimliği, performans, görsel boyutu, hata kodları. Şartlar
  kullanıcıyı bilgilendirme sorumluluğunu bize veriyor. Gizlilik politikası ve KVKK metnine eklendi
  (2026-12-24). Yapılacak: Google Play Veri güvenliği formunda cihaz kimlikleri + tanılama (aktarımda şifreli, üçüncü tarafa verilmez).
- **Beta:** Google geriye uyumluluk ve kesintisizlik sözü vermiyor; bozulursa düğme "kesilemedi" der, editör çalışır.
- Kesilen çıkartmalar yalnızca telefonda, hesaba ayrı klasörde durur (en fazla 30); hesap silinince silinir.

## OpenAlex (akademik makaleler)

Durum: **Uygun.** Veri [CC0](https://github.com/ourresearch/openalex-docs): ticari kullanım serbest, atıf rica ediliyor ama zorunlu değil.
Kod: `supabase/functions/_shared/openalex.ts`. Arama, akademisyen sayfaları ve ana sayfadaki "Üniversitelerden yeni
makaleler" rafı (yalnızca Türkçe kullanıcıya, ücretsiz okunabilen makaleler; başta `CORNER_THEMES` temaları). Bir aramada
en fazla 5 OR kullanılabilir. Makalenin metni gösterilmez;
"Oku" derginin kendi sayfasına ya da açık erişim adresine gider.

## Okuma köşesi (RSS akışları)

Durum: **Okunmadı / kısmen** (2026-12-15'te sitelerin telif notlarına bakıldı; ayrıntılı şart metinleri okunmadı).
Kod: `supabase/functions/_shared/feeds.ts` (`FEED_SOURCES`). Gösterilen: yazının başlığı, akıştaki kısa özet, akıştaki
görsel ve yayının kendi sayfasına bağlantı ("Oku"). Yazının tamamı gösterilmez, saklanmaz.

Genel kural: başlık + kısa özet + kaynak adı + bağlantı yaygın ve düşük riskli. **Görsel** daha riskli: çoğu yayında
görseller ajans / fotoğrafçı telifinde ve lisans dışı. Açık izin yoksa görsel yerine yedek kapak gösterilmesi önerilir.

Mevcut kaynaklar:

- **Sarkaç:** içerik CC BY-NC 4.0 (Gayri Ticari), **görseller lisans dışı**. Momenta ticari sayıldığı için 2026-12-15'ten
  beri özet en fazla 300 karakter (kısa alıntı + kaynak + bağlantı).
  **Yanıt (2026-12-29):** kendi görselleri ve açık kaynak görseller kullanılabilir; stok (Shutterstock) ve özel izinle
  aldıkları görseller kullanılamaz. Kaynak akışta yok, yazının sayfasında kapağın altında yazıyor;
  `_shared/feed-images.ts` bu notu okur. Yalnızca yazarın kendi fotoğrafı ve yapay zekâ / CC0 görseli gösterilir, kaynağı
  özetin altında yazar. Not yoksa, belirsizse ya da başka bir kaynak anılıyorsa (Wikimedia dahil: lisansı ayrıca
  belirtilmeli) görselsiz. Özet ve bağlantıya itiraz gelmedi.
- **Matematiksel** (matematiksel.org), Bilim: **Eklendi** (2026-12-31). Yazılı izin 2026-12-30: başlık, kısa özet ve
  kapak görseli gösterilebilir, yazının tamamı için kendi sitelerine yönlendirilir. Akışta görsel yok:
  kapak yazının sayfasındaki paylaşım görselinden alınır (`coverFromPage`). Yayına alınınca haber vermemizi
  istediler.
- **sosyalbilimler.org**, Fikir: **Eklendi** (2026-12-31). Yazılı izin 2026-12-29 ("kullanabilirsiniz"). Yazıların
  çoğu çeviri ve akışta kapak yok: görselsiz, en fazla 300 karakter özet, son 120 günün yazıları.
- **The Conversation:** yazılar yeniden yayın kurallarıyla (Republishing guidelines, CC BY-ND) paylaşılıyor; kurallar
  ayrıntılı okunmalı (atıf biçimi, görseller hariç olabilir).
- **Evrim Ağacı, bianet, Quanta, Aeon, Nautilus, Scientific American, Jacobin:** "tüm hakları saklıdır" / © notu;
  akış kullanımına özel izin ya da yasak görülmedi. Şart metinleri okunmalı.

Türkçe "Fikir" / "Siyaset" adayları (hepsinin RSS'i çalışıyor, 2026-12-15):

- **Perspektif** (perspektif.online), Fikir / Siyaset: **Eklendi** (2026-12-15). Site notu: "Kaynak gösterilmesi ve link
  verilmesi kaydıyla kısmen alıntı yapılabilir." Kodda: başlık + en fazla 300 karakter özet + yayın adı + bağlantı;
  **görsel gösterilmez** (izinde geçmiyor, `images: false`). Konu yazının kategorisinden: Siyaset / Jeopolitik →
  Siyaset, diğerleri Fikir.
- **Fikir Turu** (fikirturu.com): **Eklendi** (2026-12-25). İletişim sayfası: "Sitemize link vererek ve kaynak
  göstererek içeriklerimizden kısmen alıntı yapılabilir." Görselsiz, en fazla 300 karakter özet.
- **Daktilo1984** (daktilo1984.com): **Eklendi** (2026-12-25). Yayın ilkeleri: başka yerde yayımlayan site "yazının bir
  kısmını alıntılayıp Daktilo1984 websitesi linkine referans" verir. Görselsiz, en fazla 300 karakter özet; Project
  Syndicate çevirileri alınmaz (`skipCategory`).
- **İzin istenecekler (2026-12-25 taraması, akışları güncel):** Arkeofili, İklim Haber, Argonotlar, Sanat
  Kritik, Terrabayt; Altyazı ("izin alınmaksızın kullanılamaz"), Bilim Genç (izinsiz alıntı yasak). Hepsine
  2026-12-25'te yazıldı, 2026-12-31 itibarıyla yanıt yok. Metinler: `okuma-kosesi-email.md`.
- **Eklenmeyecek:** ArtDog ("izinsiz alıntı yapılamaz"), GazeteBilim (yalnızca ticari olmayan kullanım).
- **Yeni Arayış** (yeniarayis.com), Siyaset / analiz: güncel, görselli. Yalnızca "Copyright ©"; izin istenmeli.
- **marksist.org**, Siyaset / Teori (Jacobin'e en yakın Türkçe): görsel çoğunlukla yok. "Tüm hakları saklıdır"; izin
  istenmeli.
- **Ayrıntı Dergi** (ayrintidergi.com.tr), Fikir: üç ayda bir sayı, akış seyrek (son yazı 2026-07). Telif notu yok;
  izin istenmeli.
- **Serbestiyet**, Siyaset: çoğu yazı haber / köşe yazısı. "Kaynak gösterilse dahi, yazının tamamı izin alınmadan
  kullanılamaz" (kısmi alıntıya açık).
- Haber ağırlıklı (okuma köşesine uymuyor): Medyascope, Kısa Dalga, Evrensel, Agos, Gazete Duvar (akışta çoğunlukla
  spor / gündem).
- Akışı bulunamayan: Birikim, Sendika.org, K24, Mesele.

## Google / Apple ile giriş (OAuth)

Durum: **Uygun** (giriş sağlayıcısı; kurulum `docs/oauth-setup.md`). Supabase OAuth, tarayıcı akışı.

- **Alınan veri:** yalnızca `openid`, `email`, `profile` (Google); e-posta ve ad (Apple). Gizlilik politikası ve KVKK
  metninde yazılı (2026-12-15).
- **App Store 4.8:** Google ile giriş sunulduğu için Apple ile giriş de sunulur (iOS'ta düğme sırası Apple önce).
- **App Store 5.1.1(v):** Apple ile açılan hesap silinirken Apple bağlantısı kaldırılır: `apple_tokens` (istemci
  okuyamaz) + `_shared/apple-revoke.ts` (`delete-account`). Sırlar: `APPLE_TEAM_ID`, `APPLE_KEY_ID`,
  `APPLE_SERVICES_ID`, `APPLE_PRIVATE_KEY`.
- **Apple istemci sırrı (Supabase panosu):** .p8'den üretilen JWT en fazla 6 ay geçerli; yenilenmezse Apple ile giriş
  durur.
- **Google marka kuralları:** düğmede resmi dört renkli "G" logosu (`assets/images/google-g.svg`) ve "Google ile devam
  et" yazısı, beyaz zemin.
- **Google OAuth doğrulaması:** yalnızca temel kapsamlar kullanıldığı için Google doğrulaması gerekmez; izin ekranı
  "Yayınla" ile üretime alınır.

## MusicBrainz (değerlendirildi, eklenmedi)

Durum: **Kullanılmıyor** (2026-12-14 kararı). Kaynak: [Data License](https://musicbrainz.org/doc/About/Data_License),
[Rate Limiting](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting), [Supporters](https://metabrainz.org/supporters),
[Cover Art Archive](https://coverartarchive.org/) (2026-12-14'te okundu).

- **Temel veri CC0** (sanatçı, albüm / release group, kayıt, tarih, ISRC, MBID): ticari kullanım serbest.
- **Ek veri CC BY-NC-SA 3.0** (puanlar, etiketler, varlıklara verilen tür oyları, açıklamalar): ticari kullanıma
  kapalı. Momenta ticari olduğu için puan / tür için kullanılamaz.
- **Kapaklar** (Cover Art Archive) sahiplerinin telifinde, yeniden kullanım lisansı yok.
- **API:** IP başına ortalama saniyede 1 istek; her istekte iletişim bilgili User-Agent zorunlu; sabit saatli toplu
  işler ve sürekli yoklama istenmiyor. Ticari kullanıcılardan ücretli destekçi olmaları bekleniyor (fiyat / şart yazılı
  değil, MetaBrainz'e sorulmalı).
- **Neden eklenmedi:** kullanılabilir tek kısım (CC0) bizde zaten var. Katalogdaki müziklerin tamamında yıl ve tür
  Apple Music'ten geliyor; yeniden basım adlı albümlerde de Apple özgün yılı veriyor (örnek karşılaştırmada MusicBrainz
  ile aynı). Müzikte eksik olan puan, Momenta puanıyla dolduruluyor.
- **Yeniden değerlendirme:** Apple'da olmayan kayıtlar ya da kimlik eşleştirme (ISRC / MBID) gerekirse yalnızca CC0
  veriyle, kurallara uyarak ve önce MetaBrainz'e ticari kullanım sorularak.
