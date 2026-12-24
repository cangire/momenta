# Veri sağlayıcılarına ticari kullanım başvuruları (taslak)

Göndermeden önce köşeli parantezli yerleri doldur / kontrol et. Kullanıcı sayıları ve istek hacmi için güncel
değerleri yönetici panelindeki "Kullanım" ekranından al.

---

## 1. TMDB — ticari kullanım

**Nereye:** https://www.themoviedb.org/api-for-business (form) ya da sales@themoviedb.org
**Konu:** Commercial API use request — Momenta (iOS app, Türkiye)

> Hello TMDB team,
>
> I'm Can Gire, an independent developer based in Ankara, Türkiye. I'm building **Momenta**, a social app where people
> track and review what they watch, read, play and listen to, and share it with friends. It is live on the App Store in
> Türkiye (App Store ID 6840382509), and an Android version is planned.
>
> Momenta uses the TMDB API for movies and TV: search, title details, credits, images, videos, watch providers, discover,
> trending and now playing. TMDB data is shown on title pages, in search, in users' libraries and in their activity feed.
>
> **Why I'm writing:** the app is free to download, but it offers optional monthly memberships (Creator and Supporter,
> USD 2–5/month) and shows a small number of sponsored cards in the feed. As I understand the API Terms of Use, this makes
> it a commercial use, so I'd like to put the right agreement in place.
>
> **Current scale:** [X] registered users, about [Y] API requests per day (we cache responses server-side and only
> request what users open). We expect gradual growth, mainly in Türkiye.
>
> **Compliance:**
> - We'll show the TMDB logo and the notice "This product uses the TMDB API but is not endorsed or certified by TMDB"
>   in the app's About / Credits screen.
> - Cached TMDB data is refreshed when users open a title, and we'll purge anything older than 6 months.
> - We don't use TMDB data to train AI models.
>
> Could you let me know the options and pricing for a commercial agreement at this size?
>
> Thank you,
> Can Gire
> Momenta — cangire126@gmail.com
> https://cangires-team-momenta.expo.app

---

## 2. IGDB (Twitch) — ticari ortaklık

**Nereye:** partner@igdb.com
**Konu:** Commercial partnership request — Momenta (iOS app)

> Hello IGDB team,
>
> I'm Can Gire, an independent developer from Türkiye. I'm building **Momenta**, a social app for tracking and reviewing
> movies, TV, anime, books and **games**, and sharing them with friends. It is live on the App Store in Türkiye (App
> Store ID 6840382509).
>
> Momenta uses the IGDB API (via a registered Twitch application) to search games and show game pages: cover, release
> dates, platforms, genres, developer and a short summary. Users can also import their Steam and Xbox libraries, which we
> match to IGDB entries.
>
> The app is free, with optional monthly memberships (USD 2–5) and a few sponsored cards in the feed. Since your free
> tier is for non-commercial use, I'd like to ask about a commercial partnership.
>
> **Current scale:** [X] registered users, about [Y] IGDB requests per day, well below the 4 requests/second limit. We
> cache results server-side.
>
> We're happy to credit IGDB wherever game data appears (e.g. "Game data provided by IGDB" with a link) in any form you
> prefer.
>
> Could you tell me what a partnership would involve for a small app like this?
>
> Thank you,
> Can Gire
> Momenta — cangire126@gmail.com

---

## 3. AniList — rakip hizmet maddesi ve ticari lisans

**Nereye:** contact@anilist.co
**Konu:** Permission request — Momenta (multi-media tracker with AniList import)

> Hello AniList team,
>
> I'm Can Gire, an independent developer from Türkiye. I'm building **Momenta**, a social app where people track and
> review movies, TV, games, books, music **and anime / manga / light novels** in one place, and share them with friends.
> It is live on the App Store in Türkiye (App Store ID 6840382509).
>
> Momenta uses the AniList API to:
> - show anime, manga and light novel pages (title, cover, episodes / chapters / volumes, status, staff), and
> - let users **import their AniList list by username**, so they can bring their history from AniList into Momenta.
>
> I'm writing for two reasons:
> 1. **Competing services clause:** Momenta covers anime and manga tracking among many other media types. I'd like your
>    permission to keep using the API, and I'm happy to make the integration more complementary to AniList, e.g. linking
>    every anime / manga page back to AniList and keeping the AniList import.
> 2. **Commercial use:** the app is free with optional monthly memberships (USD 2–5) and a few sponsored cards. Revenue is
>    currently below USD 150/month. When it gets close to that, I'd like to get a commercial license — could you share
>    what it would involve?
>
> We cache results, don't store or mirror the database, and stay within the rate limits.
>
> Thank you,
> Can Gire
> Momenta — cangire126@gmail.com

---

## IsThereAnyDeal — fiyat bildirimi teyidi

**Nereye:** api@isthereanydeal.com
**Konu:** API use check — Momenta (price alerts for wishlisted games)

> Hi ITAD team,
>
> I'm the developer of **Momenta**, a social app (iOS, Android soon; Türkiye) where people track and review the
> games, films, books and music they enjoy. It has optional paid memberships, so I want to make sure our use of your API
> fits the Terms of Service.
>
> How we use the API (server-side, one registered app):
> - On a game's page we show current prices across stores (your deal URLs unchanged) and the 1-year historical low,
>   with "IsThereAnyDeal" credited under the price box and in our Data sources screen.
> - Once a day, for games users have put on their wishlist inside Momenta, we check prices (batched `games/prices/v3`)
>   and send a push notification when a game is discounted. The notification opens the game's page in Momenta, where
>   the prices and your deal URLs are shown.
>
> Price tracking is a small side feature; Momenta's focus is the social library. Still, the wishlist discount alert is
> close to your Waitlist, so I'd like to confirm it isn't considered competition under the ToS. If you'd prefer, I can
> link each alert to the game's page on IsThereAnyDeal instead, or adjust it in another way you suggest.
>
> Thanks for the API,
> [Ad Soyad]
> Momenta — https://cangires-team-momenta.expo.app
