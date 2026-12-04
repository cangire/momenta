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
- **AniList başvurusu.** Aylık gelir 150 $'a yaklaşınca, bekleyen diğer başvurularla birlikte.
- **IGDB ortaklığı.** Bekleme listesindeyiz; başvurular en geç Ocak'ta açılacak, IGDB yazacak. Yazınca ortaklığı
  tamamla (veri dökümleri açılır).
- **TMDB yanıtı.** 2026-12-03'te yazıldı, yanıt bekleniyor.
- **KLIPY reklamları (Ads API).** Kapalı. Açılırsa önce gizlilik etiketleri, ATT ve gizlilik politikası.
- **Xbox (OpenXBL).** Açık; OpenXBL / Microsoft'tan uyarı gelirse kapatılır (adımlar `third-party-terms.md`'de).
- **Comic Vine sırrı.** Kullanılmıyor; `COMIC_VINE_API_KEY` Supabase sırlarından silinebilir.

## Güvenlik

- **Profil sütunları 2. adım (en erken 2026-12-12).** Gizli tercih sütunları (`country`, `hidden_types`, `muted_push`,
  `hide_read_receipts`, `locale`, `invited_by`) şu an yalnızca oturumsuz ziyaretçiye kapalı. Güvenlik PR'ının OTA'sı
  yaygınlaşınca (eski sürümler bu sütunları doğrudan okuyor) oturum açmış kullanıcılar için de kapat:
  `revoke select on profiles from authenticated; grant select (id, username, display_name, avatar_url, created_at,
  is_supporter, pinned_creation_id) on profiles to authenticated;` — önce istemcide `profiles`'tan bu sütunları
  okuyan yer kalmadığını doğrula.
- **Hesap silmede yeniden kimlik doğrulama.** Şu an yalnızca onay metni ve istek sınırı var; çalınan oturumla silme
  için şifre / e-posta kodu iste.
- **Yapay zekâ toplam bütçe kesmesi.** `ai_budget_check` yalnızca uyarıyor; günlük toplam aşılınca AI fonksiyonlarını
  durduran bir anahtar ekle.
- **`track_open` sınırı ve `share_preview` görünürlük kontrolü** (kaldırılan / denetlenen içerik önizlenmesin).

## Mağaza / yayın

- **Google Play:** ön plan hizmeti (foreground service) açıklama videosu ve abonelik ürünleri. Kayıt metinleri:
  `docs/google-play.md`.
- **TestFlight 422:** Apple destek talebi 103030570935 (2026-12-01); yanıt gelince bak.
- **App Store:** 1.0 yalnızca Türkiye'de; diğer ülkeler sonra eklenecek.

## Kontroller

- **~2026-12-25:** `youtube-refresh` gece işi çalışıyor mu, 30 günlük YouTube verisi yenileniyor / siliniyor mu.

## Ertelenen özellikler

- **Kutu oyunları (BGG):** lisans / anahtar yüzünden bekliyor; kod `4d961cd`'de.
