# YouTube API kota artışı başvurusu (taslak)

**Form:** https://support.google.com/youtube/contact/yt_api_form ("YouTube API Services - Audit and Quota Extension
Form"). Google Cloud projesinin sahibi olan hesapla doldur. Köşeli parantezli yerleri doldur.

Google formda uygulamanın YouTube özelliklerini gösteren **ekran görüntüleri ya da kısa bir video** isteyebilir:
Reels'te fragman / sahne oynatma, kesit oluşturma, aramada YouTube kanalı / videosu, kanal sayfası. Başvurudan önce
bunları hazırla.

Başvurudan önce kontrol (`docs/third-party-terms.md` → YouTube):
- Oynatıcının önünde katman yok, kırpma yok, denetimler açık. ✓
- Gizlilik politikasında YouTube API Hizmetleri, YouTube Hizmet Şartları ve Google Gizlilik Politikası bağlantıları
  var. ✓
- **Açık soru:** saklanan YouTube verisi (kanal / oynatma listesi kayıtları, sahne arama önbelleği) Developer
  Policies'teki 30 günlük yenileme / silme kuralına uyuyor mu? Sahne önbelleği 7 gün; kanal ve oynatma listesi
  kayıtları (`media_items`, type youtube) için yenileme / silme işi yok. Denetimde sorulursa bu ilk bakılacak yer.

---

## Kuruluş / geliştirici

- **Organization name:** [Ad Soyad] (individual developer)
- **Country:** Türkiye
- **Contact email:** [e-posta]
- **Website:** https://cangires-team-momenta.expo.app
- **Privacy policy:** https://cangires-team-momenta.expo.app/privacy
- **Terms of service:** https://cangires-team-momenta.expo.app/terms

## API istemcisi

- **App name:** Momenta
- **Platforms:** iOS (App Store, Türkiye), Android (Google Play, internal testing), web
- **Google Cloud project number / ID:** [proje numarası]
- **APIs used:** YouTube Data API v3 (`search.list`, `videos.list`, `channels.list`, `playlists.list`,
  `playlistItems.list`), YouTube IFrame Player (embedded playback)
- **Is the app public?** Yes. **Monetized?** Optional paid memberships; no ads are sold on screens that show YouTube
  content.

## Kullanım açıklaması (İngilizce, forma yapıştır)

> Momenta is a social app where people track, rate and discuss the films, TV shows, games, books and music they enjoy.
> YouTube is used in three places:
>
> 1. **Reels (vertical feed of short videos):** trailers and featurettes for titles (video IDs come from TMDB, no Data
>    API quota), plus popular scenes from shows the user watched. Scenes are found with `search.list` once per title
>    and cached for 7 days, shared across users. Videos always play in the official embedded YouTube player with its
>    controls visible; we never overlay, crop or obscure the player, and we never download or store video/audio.
> 2. **Search and library:** users can search for YouTube channels and videos and add a channel or playlist to their
>    library. We use `search.list` (cached 24 hours per query), `channels.list` and `playlists.list` to show the
>    channel's name, thumbnail and recent uploads, with links to YouTube.
> 3. **Clips:** users can share a moment from a YouTube video as a start/end timestamp on the original video. The
>    video itself is never copied; it plays from YouTube.
>
> We do not use YouTube data for advertising, profiling or AI training, and we don't sell or share it.

## Neden daha fazla kota gerekli

> Our current quota is 10,000 units/day. Most of it goes to `search.list` (100 units per call): about 100 searches a
> day across all users. We already cache searches (24 hours per query, scene results 7 days per title and shared by
> all users), limit each user to 12 scene searches a day and cap scene searches at 50 a day for all users together, so
> user searches keep at least half of the quota.
>
> With [X] registered users and steady growth, user searches alone are expected to reach about [Y] searches/day
> within a few months. We request **[100,000]** units/day.

Tahmin için yönetici panelindeki "Kullanım" ekranından günlük YouTube araması sayısını al. Kabaca: günlük aktif
kullanıcı × kişi başı arama (≈1–2) × 100 birim + sahne tavanı (50 × 100 = 5.000).

## Uyum (formdaki onay kutuları)

- YouTube API Services Terms of Service ve Developer Policies'i kabul et.
- "Does your app display YouTube data alongside other data / ads?": Ads are not sold on screens with YouTube content;
  sponsored cards never appear in lists that contain YouTube videos.
- "Do you store YouTube data?": Video IDs and titles of scenes (7-day cache), search results (24-hour cache), channel
  / playlist records users add to their library (name, thumbnail, ID). [30 günlük kural netleşince güncelle.]
