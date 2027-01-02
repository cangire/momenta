# Sonraya bırakılan işler

Unutulmasın diye tek liste. Bir iş yapılınca buradan silinir (ayrıntısı kendi belgesinde kalır). Yasal durumların
tamamı: `docs/third-party-terms.md`.

## Yasal / dış servisler

- **YouTube kota artışı başvurusu.** Taslak: `docs/youtube-quota-request.md` (ekran görüntüsü / video gerekebilir).
  Ne zaman: günlük kullanım kotanın %50–70'ine çıkmaya başlayınca (onay haftalar sürebilir). Alarm kurulu: günlük
  kullanım %50'yi ve %80'i geçince yöneticilere uygulama bildirimi gider (`add_youtube_units`, sayaç
  `youtube_quota_usage`); kota dolunca ayrıca "veri kaynağı erişimi reddedildi" uyarısı gelir. Günlük kota dolarsa
  YouTube arama ve kesitler çalışmaz. Kesin rakam: Google Cloud Console → APIs & Services → YouTube Data API v3 →
  Quotas.
- **IsThereAnyDeal teyit e-postası.** Taslak: `docs/api-requests.md`. İstek listesi indirim bildirimi (`price-watch`)
  ITAD'ın Waitlist'ine benziyor; "rakip değil" teyidi istenecek. Gönderilene ve yanıt gelene kadar fiyat özelliği
  büyütülmez (ayrı fiyat sayfası, fiyat geçmişi, mağaza bazlı uyarı yok).
- **Open Library izin e-postası.** Taslak: `docs/open-library-email.md` (kapakları kendi önbelleğimizden sunma ve ticari
  kullanım). İzin gelirse kapaklar için önbellekli bir Worker yolu yazılır; gelmezse bugünkü gibi kalır.
- **Yayınevi / kitapçı izin e-postaları.** Taslaklar ve adres listesi: `docs/yayinevi-email.md` (yeni Türkçe kitapların
  bilgisi ve kapağı).
- **ISBNdb (yeni Türkçe kitaplar, hızlı kapaklar).** Kod hazır, taslak PR #364'te bekliyor; ayda 14,99 $ olduğu için
  uygulama gelir getirince yeniden değerlendirilecek. Açmak için: abonelik + `ISBNDB_API_KEY` sırrı + PR.
- **AniList başvurusu.** Aylık gelir 150 $'a yaklaşınca, bekleyen diğer başvurularla birlikte.
- **IGDB ortaklığı.** Bekleme listesindeyiz; başvurular en geç Ocak'ta açılacak, IGDB yazacak. Yazınca ortaklığı
  tamamla (veri dökümleri açılır).
- **TMDB yanıtı.** 2026-12-03'te yazıldı, yanıt bekleniyor.
- **KLIPY özel ortaklığı.** GIF üstüne yazı / çıkartma ve ses 2026-12-23'te kapatıldı; açmak için KLIPY ile ortaklık
  gerekiyor (aylık kullanım rakamı istiyorlar). Kullanıcı sayısı artınca yeniden sorulur.
- **KLIPY reklamları (Ads API).** Kapalı. Açılırsa önce gizlilik etiketleri, ATT ve gizlilik politikası.
- **Xbox (OpenXBL).** Açık; OpenXBL / Microsoft'tan uyarı gelirse kapatılır (adımlar `third-party-terms.md`'de).
- **Okuma köşesi izinleri.** 2026-12-25'te 13 Türkçe yayına yazıldı, 3 yanıt geldi, 10'u bekleniyor (durum ve metinler:
  `okuma-kosesi-email.md`). Ayrıntı: `third-party-terms.md` → Okuma köşesi.
- **Google / Apple ile giriş kurulumu.** Adımlar `docs/oauth-setup.md`: Google Cloud izin ekranı ve Web istemcisi,
  Apple Services ID + .p8 anahtarı, Supabase sağlayıcıları ve Apple sırları. Kurulunca webde ve telefonda dene, Apple
  hesabı silmede iptali kontrol et.
- **Apple istemci sırrı (her 6 ayda bir).** Supabase'teki Apple sağlayıcısının JWT'si en fazla 6 ay geçerli; kurulum
  tarihinden 5 ay sonra yenile.
- **Comic Vine sırrı.** Kullanılmıyor; `COMIC_VINE_API_KEY` Supabase sırlarından silinebilir.

## Mağaza / yayın

- **Google Play:** ön plan hizmeti (foreground service) açıklama videosu ve abonelik ürünleri (önce Play Console'da
  Google Payments satıcı hesabı gerekiyor; sende, 2026-12-18; sonra iki abonelik + RevenueCat bağlantısı benden). Kayıt metinleri:
  `docs/google-play.md`.
- **TestFlight 422:** Apple destek talebi 103030570935 (2026-12-01); yanıt gelince bak.
- **App Store:** 1.0 yalnızca Türkiye'de; diğer ülkeler sonra eklenecek.
- **Bir sonraki native derleme** (Android versionCode 6 + iOS build 12; kota az, işleri biriktirip tek seferde):
  - **Arka plan silme** hazır (`modules/momenta-cutout`). Android sürümü mağazaya gitmeden: Google Play
    Veri güvenliği formuna ML Kit ölçümleri (`third-party-terms.md` → ML Kit).
  - Derlemeden önce main'e gir (fingerprint değişir; dağıtılana kadar main'den OTA gitmez). Derlemeden sonra
    gerçek telefonda dene.

## Kontroller

- **2026-12-16:** Apple Books adımının ilk çalışması (`book-details-apple`, 08:45 TR). `net._http_response`'ta
  yanıt (`checked` / `found`, beklenti 15'te ~5–7), Sentry'de iTunes hatası var mı; doldurulan türler mantıklı mı
  (`metadata->>'apple_checked_at'` bugünkü kitaplar). Kitaplarda tür 2026-12-15'te %26.
- **2026-12-15 (tamam):** yeni gece işleri ilk gece başarılı (podcast 52/60, Steam 80 dolduruldu, kitap 16 tür / 25
  puan). Yaklaşık 2026-12-19'da: podcastlerin hepsinde yıl denendi mi, Steam kimlikli oyunların hepsinde özet var mı,
  oyunlarda tür (%64) / yıl (%77) ve kitaplarda tür (%16) / puan (%38) oranı arttı mı.
- **~2026-12-25:** `youtube-refresh` gece işi çalışıyor mu, 30 günlük YouTube verisi yenileniyor / siliniyor mu.

## Ertelenen özellikler

- **Kutu oyunları (BGG):** lisans / anahtar yüzünden bekliyor; kod `4d961cd`'de.
- **Yakında: albüm ve kitap rafı.** 2026-12-17'de denendi, veri yetersiz:
  - iTunes Search 12 tanınmış sanatçıda gelecek tarihli albüm vermedi; Apple Music'in "coming soon" RSS'i yok.
  - Apple Books'ta 6 yazarın ön siparişleri çoğunlukla başka dillerdeki çeviriler; Türkiye mağazasında hiç yok.
  - Yarım kalan kod (yazar başına 7 gün önbellek, kişisel raf) `git stash`'te: "Yakında: Apple ön sipariş rafı".
  - Yeniden bakmak için seçenekler: MusicBrainz (önce MetaBrainz'e sorulur, `third-party-terms.md`) ya da Apple
    Music API (geliştirici anahtarı). Kütüphanedeki kitapların çıkış günü bildirimi zaten var (Open Library).
- **Momo'ya aksesuar (destekçiye).** Ne zaman: 1.2.0 yayınlandıktan sonraki ilk güncelleme (2027-01-02 kararı).
  Taslak çizimler Momo'nun gerçek görselleri üstünde denendi, açık ve koyu temada küçük boyda da okunuyor.
  - İlk parti: papyon, zilli tasma, bere, taç, sihirbaz şapkası. Atkı patilerin arkasında kalıyor, pelerin kuyrukla
    karışıyor; ikisi sonraya.
  - En fazla bir şapka ve bir boyun aksesuarı; hepsi birden kalabalık duruyor.
  - Destekçi teması sayfasında "Momo'nun kıyafeti" bölümü. Seçilen şapka mevsim şapkasının yerine geçer, seçilmezse
    mevsimlik kalır. Kulaklık takınca şapka çıkar (`hatFits`). Destekçi olmayan önizler, kullanamaz.
  - Zor kısım boyun: şapka başla birlikte hareket ediyor, boyundaki yatarken, tırmalarken ve kutuya girerken ayrıca
    ayarlanmalı. Çizimler `scripts/momo-kedi.mjs`'e eklenir; seçim için profilde yeni sütun (migration) gerekir.
- **Rehberden arkadaş bulma.** Ne zaman: kullanıcı sayısı artınca (2026-12-17'de 7 hesap vardı, eşleşme neredeyse
  sıfır olurdu); o zamana kadar "Arkadaşlarını bul" ekranındaki davet bağlantısı kullanılır. Instagram'dan bulma mümkün
  değil (takip listeleri dışarı verilmiyor). Gerekenler:
  - Eşleşecek bilgi: hesaplarda telefon numarası yok, yalnızca e-posta var; rehberler çoğunlukla numara. İsteğe bağlı
    (doğrulamalı) telefon numarası alanı ya da yalnızca e-postayla eşleşme kararı.
  - Yerel modül (`expo-contacts`): yeni iOS + Android derlemesi; eski derlemede `requireOptionalNativeModule` ile.
  - Gizlilik: numara / e-postalar telefonda karartılıp (hash) gönderilir, sunucuda saklanmaz; izin metni amacı söyler.
  - Belgeler (ben yazarım, sen onaylarsın): gizlilik politikası ve KVKK aydınlatma (`legal.json`, tr + en, `updated`).
  - Sen: App Store gizlilik etiketi ve Google Play Veri güvenliği formuna "Kişiler".
- **Yapay zekâyla resim çizme / değiştirme** ("gerçek bir kedi çiz", yüz değiştirme). Ne zaman: Üretici aboneleri
  gelip gelir oluşunca ve moderasyon düzeni oturunca. Bugünkü editör yapay zekâsı (Claude) resim üretmez, yalnızca
  yazı / emoji / balon / kırpma / animasyon adımları verir (#341). Gerekenler:
  - Resim modeli sağlayıcısı seçimi (anahtar sende); resim başına maliyet → Üretici'de aylık hak sınırı.
  - Kötüye kullanım: gerçek kişilerin yüzünü değiştirme ve müstehcen / şiddet üretimi engellenir; üretilenlere
    "yapay zekâ ile düzenlendi" etiketi; şikâyet akışı mevcut.
  - Belgeler (ben yazarım, sen onaylarsın): gizlilik politikası ve KVKK (yeni veri işleyen, fotoğrafların yurt dışına
    aktarımı), kullanım şartlarına yapay zekâ içeriği kuralı.
  - Sen: App Store gizlilik etiketi ve Google Play Veri güvenliği formu.
