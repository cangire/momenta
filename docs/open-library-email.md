# Open Library'ye izin e-postası (2026-12-24’te gönderildi, yanıt bekleniyor)

Kime: openlibrary@archive.org
Konu: Caching book covers for a small book-tracking app (Momenta)

Hello Open Library team,

I am an individual developer and I run Momenta (https://mymomenta.app), a small app where people keep track of the
books, films and games they enjoy. Book information and covers come from Open Library, and we credit you in the app.

I have two questions:

1. Covers. We load covers directly from covers.openlibrary.org, as your Covers API page asks. On 22 December 2026 some
   covers took 20 to 45 seconds to load for us because of the redirect to archive.org. May we keep a cached copy of only
   the covers our users actually open, and serve it from our own domain? Each cover would be requested from you once
   instead of once per user, with no crawling or bulk download, and with a link back to Open Library.
2. API use. Momenta has optional paid memberships. Our traffic is low today. Is this use fine with you, and is there a
   traffic level at which you would like us to contact you or switch to the data dumps?

If you prefer that we do not cache covers, we will keep loading them from your address as we do now.

Thank you for the great work,
[Adın]
