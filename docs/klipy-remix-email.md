# KLIPY: remix confirmation email (draft)

**To:** developers@klipy.com
**Subject:** Integration question: user overlays on KLIPY GIFs (no re-hosting)

---

Hi KLIPY team,

We integrate the KLIPY GIF API in our mobile app, Momenta (iOS/Android). We follow the Integration Requirements:
media loads directly from the API URLs, unchanged, with no proxy, cache or re-hosting. We also show the "Search KLIPY"
placeholder, the "Powered by KLIPY" mark and the watermark on shared GIF cards, and we call the share endpoint.

We'd like to confirm three use cases in writing before we launch them:

1. **Overlays drawn on top of a KLIPY GIF.** A user adds text, emoji stickers or a speech bubble on top of a GIF. The GIF
   still loads from the original KLIPY URL, unchanged. The overlays are stored separately in our database (text,
   position, size) and drawn on top in the app. No new image or video file is created, and nothing is baked into the
   media.
2. **A separate audio track.** A user records their own voice, which is stored on our servers as a separate audio file
   and played alongside the GIF. The GIF itself is unchanged.
3. **"Make one with this GIF".** Another user starts a new post from the same KLIPY GIF (same URL and slug), with their
   own overlays or audio.

We don't crop, re-encode, merge or download the media.

Are these use cases allowed under the KLIPY API terms? If any of them need changes (for example, overlay size limits,
or keeping the watermark visible), we're happy to adjust.

Thanks,
[Name]
Momenta
