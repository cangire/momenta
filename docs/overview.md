# Momenta: genel bakış

Uygulamanın ne yaptığı, nasıl kurulduğu ve hangi kütüphaneler ile servislerin kullanıldığı. Durum: **13 Aralık 2026**
(sürüm 1.0.1, build 9 App Store incelemesinde). Ayrıntılar için ilgili dosyalara bakılmalı; bu belge harita.

## 1. Ürün

Film, dizi, anime, manga, roman, oyun, kitap, makale, müzik, podcast, sesli kitap, çizgi roman ve YouTube içeriklerini
tek kütüphanede toplayan, arkadaş önerileri merkezli sosyal mobil uygulama. Başlıca özellikler:

- **Kütüphane:** durum (izliyorum, bitirdim…), puan, bölüm / sayfa ilerlemesi, istatistik, takvim (çıkış tarihleri),
  "şimdi platformda" ve oyun indirimi bildirimleri. İçe aktarma: Netflix, Letterboxd, IMDb, MyAnimeList, AniList,
  Spotify, YouTube Music, Steam, Xbox.
- **Keşif:** vitrin rafları, arama (bütün türler), tür / yıl / puan ile keşif, yakında çıkacaklar, kişi sayfaları,
  Reels (dikey fragman / kesit), yapay zekâ asistanı ("bu akşam ne izlesem") ve kişisel öneriler.
- **Sosyal:** takip, akış (takip ettiklerin + Sana Özel), gönderiler, eleştiriler ve cevaplar, yorumlar, beğeni,
  yeniden gönderi, listeler, öneri sohbetleri, grup sohbetleri (etkinlik, sesli buluşma), birebir ve oda sesli sohbet.
- **Yaratıcı:** anlık (meme) editörü (sahne kareleri, kendi görselin, KLIPY GIF'leri, katmanlar, yapay zekâ ile
  düzenleme), kesit (fragman dublajı, kendi videon), seslendirme ve efektler, GIF remix, "Sizden gelenler" üretici
  eserleri ve üretici paneli.
- **Gizlilik:** gizli hesap ve takip istekleri, yorum izni (herkes / takipçiler), yalnızca takipçilere açık gönderi,
  engelleme, sessize alma, şikâyet ve itiraz.
- **Üyelik:** destekçi ve üretici üyelikleri, tanıtım kredileri (RevenueCat); destekçiye reklamsız.
- **Yönetim:** şikâyet moderasyonu, itirazlar, geri bildirim ajanı, üyelik verme, ekip rolleri, kullanım sayaçları,
  sponsorlu kartlar, yapay zekâ maliyet paneli ve acil durdurma.

## 2. Depo yapısı

pnpm monorepo (`pnpm-workspace.yaml`): `pnpm@12`, Node 22+ (CI'da 24).

| Klasör                | İçerik                                                                             |
| --------------------- | ---------------------------------------------------------------------------------- |
| `apps/mobile`         | Expo uygulaması (iOS, Android, web)                                                |
| `packages/shared`     | Ortak tipler ve yardımcılar (`@momenta/shared`, derleme yok, `src/index.ts`)       |
| `services/worker`     | Yer tutucu (ileride kuyruk işçisi)                                                 |
| `supabase/migrations` | Veritabanı şeması, RLS, RPC'ler, cron işleri (142 dosya)                           |
| `supabase/functions`  | Deno edge fonksiyonları (41 + `_shared`)                                           |
| `supabase/tests`      | Deno testleri, canlı salt okunur duman testleri, pgTAP kural testleri              |
| `legal-site/`         | Statik hukuki sayfalar (`scripts/build-legal.mjs` ile `legal.json`'dan)            |
| `docs/`               | Bu belge, dış servis şartları, mağaza metinleri, ertelenenler, başvuru taslakları  |
| `.claude/skills/`     | Çalışma kuralları: `momenta-dev`, `momenta-legal`, `momenta-release`, `momenta-ux` |

Komutlar (kökten): `pnpm dev`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (`test:client` + `test:server`).

## 3. Mobil uygulama

### Temel

- **Expo SDK 58**, React Native 0.88, React 19.3, TypeScript 6.0.
- **Expo Router** (dosya tabanlı yönlendirme, `src/app`), tipli rotalar ve **React Compiler** açık.
- Web çıktısı tek sayfa (`output: "single"`): paylaşım sayfaları, hukuki sayfalar ve önizleme için.
- Tema: tek koyu palet (`constants/colors.ts`, vurgu mor `#8B5CF6`).
- Çok dilli: kendi hafif katmanımız (`lib/i18n.ts`), sözlükler `src/locales/{tr,en}/*.ts`. Türkçe kaynak; eksik
  İngilizce anahtar derleme hatası verir. Sunucu da `Accept-Language` ile dile göre yanıt ve bildirim üretir.

### Ekranlar (`src/app`)

- **Giriş akışı** (`_layout.tsx` içinde `Stack.Protected`): giriş / kayıt (Turnstile captcha) → profil oluşturma →
  yaş kontrolü (13+) → uygulama. Oturum yoksa ilk açılış giriş ekranıdır (App Store reddinin düzeltmesi, #223).
- **Sekmeler:** Ana sayfa, Ara, Akış, Kütüphane, Profil.
- **İçerik:** `media/[id]`, `person/[id]`, `discover`, `upcoming`, `calendar`, `reels`, `assistant`, `taste`,
  `bulk-add`, `video-import`, `music-import`.
- **Sosyal:** `user/[username]`, `user-library`, `post-new`, `post/[id]`, `activity`, `recommendation/[id]`, `inbox`,
  `group/*`, `notifications`, `follow-requests`, `muted`, `blocked`, `community`, `list/*`, `voice`.
- **Yaratıcı:** `meme-new`, `meme/[id]`, `meme-list`, `gifs`, `creation-new`, `creation/[id]`, `creator`.
- **Ayarlar:** `settings` (kategoriler), `settings/[section]` (satırları `components/settings/`), `profile-edit`, `privacy-settings`, `notification-settings`, `content-types`,
  `membership`, `feedback`, `appeals`, `stats`, `guide`.
- **Yönetici:** `admin`, `admin-appeals`, `admin-feedback`, `admin-members`, `admin-team`, `admin-usage`, `admin-ads`.
- **Herkese açık web:** `privacy`, `terms`, `kvkk`, `delete-account`, `s/[kind]/[id]` (paylaşım bağlantısı önizlemesi).

### Kod düzeni

- `src/lib/` (66 modül): veri erişimi ve iş mantığı (Supabase sorguları, RPC'ler), her alan için bir dosya
  (`library`, `social`, `memes`, `klipy`, `purchases`, `push`, `usage`…).
- `src/components/` (~100): ekran parçaları. Büyük ekranlar klasörlere bölündü: `meme-editor/`, `reels/`, `search/`,
  `group-chat/`.
- `src/providers/`: dil, oturum / profil, okunmamış sayaçları.
- **İsteğe bağlı yerel modül deseni:** yeni yerel paketler `requireOptionalNativeModule` ile kontrol edilip dinamik
  yüklenir. Böylece eski geliştirici derlemesi çökmez (`haptics`, `orientation`, `video`, `voice`).
- **Liste performansı:** uzun listelerin ortak ayarları `lib/list-perf.ts`'te; görseller `expo-image` ile.
- Yerel modül `modules/momenta-call` (Swift): CallKit ve PushKit ile birebir sesli arama.

### Kütüphaneler (apps/mobile)

| Alan         | Paketler                                                                                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Çekirdek     | `expo`, `react`, `react-native`, `react-native-web`, `expo-router`, `react-native-screens`, `react-native-safe-area-context`, `react-native-gesture-handler`                                              |
| Arka uç      | `@supabase/supabase-js`, `react-native-url-polyfill`                                                                                                                                                      |
| Depolama     | `expo-secure-store` (oturum, Keychain), `@react-native-async-storage/async-storage` (tercihler)                                                                                                           |
| Hata izleme  | `@sentry/react-native`                                                                                                                                                                                    |
| Ödeme        | `react-native-purchases` (RevenueCat)                                                                                                                                                                     |
| Sesli sohbet | `@livekit/react-native`, `@livekit/react-native-webrtc`, `livekit-client` (web), LiveKit / WebRTC config eklentileri                                                                                      |
| Bildirim     | `expo-notifications`, `expo-device`                                                                                                                                                                       |
| Güncelleme   | `expo-updates` (OTA), `expo-dev-client`                                                                                                                                                                   |
| Medya        | `expo-image`, `expo-image-picker`, `expo-audio`, `expo-video`, `expo-video-thumbnails`, `react-native-view-shot` (editör görüntüsü)                                                                       |
| Dosya        | `expo-document-picker`, `expo-file-system`, `fflate` (içe aktarma zip'leri)                                                                                                                               |
| Görsel       | `react-native-reanimated` (+ `react-native-worklets`), `@expo/vector-icons` (Ionicons), `expo-font` ve altı meme yazı tipi (`@expo-google-fonts/*`, OFL)                                                  |
| Gömülü       | `react-native-webview` (YouTube oynatıcı, Turnstile)                                                                                                                                                      |
| Diğer        | `expo-localization`, `expo-age-range` (yaş aralığı API'si), `expo-linking`, `expo-web-browser`, `expo-haptics`, `expo-screen-orientation`, `expo-splash-screen`, `@react-native-community/datetimepicker` |

Kurulu ama doğrudan kullanılmayanlar (eklenti, bağımlılık ya da yedek): `expo-status-bar`, `expo-system-ui`,
`expo-symbols`, `expo-glass-effect`, `@expo/ui`.

## 4. Arka uç (Supabase)

Postgres, Auth, Storage, Realtime ve Edge Functions kullanılır. Yalnızca uzak proje var; CLI komutları
`--remote` ile çalışır. Eklentiler: `pg_cron`, `pg_net`, `pg_trgm`.

### Güvenlik modeli

- **İstemciye güvenme:** bütün tablolarda RLS açık. Yazma işlemleri ya RLS kurallarından, ya security definer
  RPC'lerden, ya da hizmet anahtarıyla çalışan edge fonksiyonlarından geçer.
- **Kişisel sütunlar gizli:** `profiles` tablosunda başkalarına yalnızca herkese açık sütunlar açık. Sahibi kendi
  bilgilerini `my_profile_private()` ile okur.
- **Görünürlük:** engelleme (`is_blocked_between`), gizli hesap (`can_see_user`) ve kilitli gönderi
  (`can_see_post`) RLS'te uygulanır. Akışlar invoker olduğu için bu kurallar onlara da uygulanır.
- **Kötüye kullanım önlemleri:** hız sınırları (`rate_limits`, `usage_rate`), kullanıcı adı kuralları, yapay zekâ
  moderasyonu, şikâyet ve itiraz.
- **Hesap güvenliği:** hesap silme yakın zamanda yeniden giriş ister (`_shared/recent-auth.ts`). İç işler gizli
  başlıkla korunur (`x-internal-secret`).

### Veri alanları (migration grupları)

- **Çekirdek:** profiles, media_items, external_ids, availability, user_library, reviews, follows, recommendations,
  `home_cache` (API önbelleği).
- **Kütüphane:** ilerleme, istatistik, takvim (`media_events`), platform ve fiyat izleme, içe aktarma, sıfırlama ve
  geri yükleme.
- **Sosyal:** posts, comments (tek tablo, `target_type`), beğeniler, reposts, lists, blocks, mutes, reports,
  follow_requests.
- **Yaratıcı:** memes (overlays, caption_style, ses ve kesit alanları), creations, creation_updates, promosyonlar.
- **Sohbet:** recommendation_messages, chat_groups, group_events, voice_calls, voip_tokens (Realtime yayını açık).
- **Bildirim:** notifications ve push_tokens. Bir tetikleyici `send-push`'u çağırır; bildirim dili
  kullanıcınınkiyle eşleşir.
- **Üyelik:** memberships, revenuecat_events, app_config.
- **Moderasyon:** moderation_log, moderation_appeals, feedback (yapay zekâ ile değerlendirme), admins ve roller.
- **Yapay zekâ maliyeti:** `ai_calls` (her çağrının tokeni ve tahmini maliyeti), saatlik bütçe kontrolü, acil
  durdurma (`ai_allowed()`; günlük sert limit 15 $ ya da elle).
- **Kullanım sayaçları (kişisel veri yok):** usage_daily, usage_events_daily. IP adresi yalnızca tuzlu özet olarak
  hız sınırında tutulur ve kısa sürede silinir.
- **Saklama kuralları:** TMDB verisi 150 günde yenilenir, 180 günde silinir. YouTube verisi 25 günde yenilenir, 30
  günde silinir. Kullanılmayan yüklemeler temizlenir.

### Edge fonksiyonları (`supabase/functions`)

- **İçerik:** `search`, `media-detail`, `home`, `discover`, `upcoming`, `day-releases`, `person`, `reels`, `media-images`.
- **İçe aktarma ve hesap bağlama:** `video-match`, `music-match`, `steam-*`, `xbox-*`, `link-confirm`.
- **Sosyal ve yaratıcı:** `community` (gönderi ve yorum yazma, dil denetimi, yorum izni), `voice` (LiveKit anahtarı,
  VoIP push).
- **Yapay zekâ:** `assistant`, `suggestions`, `meme-ai`, `creator-ai` (Haiku); `feedback-triage` (Opus); moderasyon
  `moderate-meme` ve `moderate-report` (Haiku); `spoiler-check`; `momo` (kedinin başlama, sezon sonu ve bitirmedeki sözü, günde 5, en çok 2'si Sonnet'e yazdırılır;
  yazılan cümle `momo_lines`ta saklanır, aynı esere aynı şeyi yapanlara ondan gösterilir; çok bilinen eserlerinki, sezon sezon, hazır: `_shared/momo-seed.json`).
- **Hesap:** `username-login`, `delete-account`, `export-data` (KVKK / GDPR veri indirme), `revenuecat-webhook`.
- **Gece işleri (pg_cron):**
  - takvim ve bildirim: `release-calendar`, `availability-watch`, `price-watch`, `person-releases`;
  - veri yenileme ve saklama: `tmdb-refresh`, `youtube-refresh`, `media-en-fill`;
  - temizlik: `storage-cleanup` ve SQL temizlik işleri.
- **Tetikleyiciyle çalışanlar:** `send-push`, `moderate-meme`, `moderate-report`, `feedback-triage`.
- **`_shared/` modülleri:**
  - dış API istemcileri: TMDB, AniList, IGDB, Open Library, OpenAlex, Apple, YouTube, Steam, OpenXBL, ITAD, RSS;
  - HTTP ve i18n yardımcıları;
  - Sentry gönderici (SDK'sız);
  - yapay zekâ kapısı ve kaydı;
  - APNs.

Yapay zekâ "acil durdurma"ya bağlı özellikler: asistan, öneriler, meme-ai, creator-ai, geri bildirim değerlendirmesi.
Moderasyon ve spoiler kontrolü güvenlik için bağlı değil.

## 5. Dış servisler

Ayrıntılı şartlar ve durumlar için bkz. `docs/third-party-terms.md` (her dış API değişikliğinden önce okunur).

| Servis                           | Ne için                               | Durum                                                  |
| -------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| TMDB                             | Film / dizi verisi ve görselleri      | Ticari kullanım başvurusu bekliyor                     |
| IGDB (Twitch)                    | Oyun verisi                           | Bekleme listesinde                                     |
| AniList                          | Anime, manga, roman                   | Gelir eşiğinde başvurulacak                            |
| Apple (iTunes, Music, Books)     | Müzik, podcast, çizgi roman, kapaklar | Uygun                                                  |
| Open Library, OpenAlex, GCD, RSS | Kitap, makale, çizgi roman            | Uygun                                                  |
| YouTube                          | Fragman oynatıcı, Data API            | Uygun (kurallarla); kota artışı taslağı hazır          |
| KLIPY                            | GIF ve çıkartma                       | Production onaylı; remix teyidi e-postası gönderilecek |
| Steam, OpenXBL, ITAD             | Oyun içe aktarma, fiyat               | Uygun / koşullu                                        |
| Anthropic (Claude)               | Yapay zekâ özellikleri ve moderasyon  | Kullanımda, maliyet sınırlı                            |
| RevenueCat                       | Abonelik ve tanıtım satın alma        | Kullanımda                                             |
| Sentry                           | Hata izleme (uygulama ve sunucu)      | Kullanımda                                             |
| Cloudflare Turnstile             | Giriş captcha'sı                      | Kullanımda                                             |
| LiveKit                          | Sesli sohbet                          | Kullanımda                                             |
| Expo / EAS                       | Derleme, OTA, web barındırma, push    | Kullanımda                                             |
| Firebase (FCM), APNs             | Android push, iOS VoIP push           | Kullanımda                                             |

Comic Vine ve Deezer şartlara uymadığı için çıkarıldı.

## 6. Derleme ve yayın

- **EAS profilleri** (`apps/mobile/eas.json`): `development` (geliştirici derlemesi), `preview`, `production`.
  Production'da otomatik build numarası var, sürüm uzaktan yönetiliyor.
- **Uygulama:** `app.momenta.mobile`. Sürüm `app.json`'da. Runtime sürümü fingerprint'ten türetilir: yerel değişiklik
  yoksa güncelleme OTA ile gider.
- **Yayın akışı** (ayrıntı `.claude/skills/momenta-release`):
  1. PR açılır ve CI geçer.
  2. Birleştirilir.
  3. `db push` ile migration'lar uygulanır.
  4. Değişen fonksiyonlar deploy edilir.
  5. Fingerprint karşılaştırılır.
  6. iOS OTA gönderilir.
  7. Gerekirse web yayınlanır (`expo export -p web` → `eas deploy --prod`).
  8. Sentry kontrol edilir.
- **Web:** EAS Hosting'de (`cangires-team-momenta.expo.app`). Hukuki sayfalar, tam web uygulaması ve iOS evrensel
  bağlantı dosyası burada.
- **Paylaşım sayfaları:** `mymomenta.app/s/<tür>/<kimlik>`, Cloudflare Worker (`share-worker/`). Sunucuda üretilen
  ~10 KB HTML ve bağlantı önizlemesi (og:*); mymomenta.app'teki diğer adresler expo.app'e yönlenir. Yayın:
  `share-worker/wrangler.toml`.
- **CI** (`.github/workflows/ci.yml`), her PR'da üç iş çalışır:
  - `check`: tip kontrolü (uygulama ve edge fonksiyonları), lint, jest, Deno testleri.
  - `db`: bütün migration'lar boş bir yerel Postgres'e uygulanır, ardından pgTAP kural testleri çalışır.
  - `e2e`: örnek verili geçici bir Supabase'e karşı web uygulaması gerçek tarayıcıda gezilir.
- **Mağaza:** App Store ve Google Play hazırlığı (`docs/app-store.md`,
  `docs/google-play.md`, `docs/testflight.md`).

## 7. Testler

| Katman               | Araç                       | Yer                                                       | Yaklaşık |
| -------------------- | -------------------------- | --------------------------------------------------------- | -------- |
| İstemci              | jest-expo, Testing Library | `apps/mobile/src/**/__tests__`                            | 80       |
| Ortak paket          | `node --test`              | `packages/shared/src/index.test.ts`                       | 21       |
| Edge fonksiyonları   | Deno test                  | `supabase/functions/_shared/*_test.ts`, `supabase/tests/` | 65       |
| Veritabanı kuralları | pgTAP                      | `supabase/tests/database/*.test.sql`                      | 23       |

Kural: her geliştirme aynı PR'da testleriyle gelir. RLS, tetikleyici ya da security definer değişikliğine pgTAP testi
yazılır. `scripts/load/k6-read.js` okuma yük testi.

Uçtan uca testler `e2e/` klasöründedir: `sayfalar.test.mjs` bütün sayfaları açar (çökme, boş ekran, reddedilen veritabanı
isteği), `akislar.test.mjs` ana akışları kullanıcı gibi dener. Yeni sayfa eklenince adresi `sayfalar.test.mjs`'e yazılır,
yoksa test kalır. Yerelde (Docker ve Chrome gerekir): `supabase start`, sonra `pnpm e2e`. Yalnızca yerel Supabase'e karşı
çalışır. Dış servis isteyen fonksiyonlar (arama, öneri, kişi sayfası, reels) ve telefona özgü parçalar (kamera, bildirim,
sesli sohbet) burada denenmez.

## 8. Hukuk ve gizlilik

- Metinler `apps/mobile/src/constants/legal.json` dosyasında (Türkçe ve İngilizce): gizlilik politikası, kullanım
  şartları, KVKK aydınlatma metni, hesap silme. Uygulamada ve web'de aynı kaynaktan gösteriliyor.
- **Veri hakları:** verilerini indirme (`export-data`), hesap sıfırlama ve silme, bildirim tercihleri. Yaş kontrolünde
  doğum tarihi tutulmaz, yalnızca yaş aralığı tutulur.
- Kontrol listesi: `.claude/skills/momenta-legal`. Veri toplayan ya da dış servis ekleyen her işten önce okunur.

## 9. Açık işler

`docs/later.md` (ertelenenler ve başvurular), `docs/third-party-terms.md` (servis durumları), `docs/api-requests.md`
ve `docs/klipy-remix-email.md` (gönderilecek e-posta taslakları).
