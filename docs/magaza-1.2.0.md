# 1.2.0 mağaza metinleri ve veri formu (taslak)

Hazırlanma: 2026-12-26. Hiçbiri mağazaya girilmedi. Sınırlar: App Store "Yenilikler" 4000, Google Play sürüm notu 500
karakter. Yayın sırası: [surum-1.2.0.md](surum-1.2.0.md).

## 1. App Store: Yenilikler

### Türkçe

```text
Momenta baştan aşağı yenilendi.

YENİ GÖRÜNÜM
• Gece mavisi ve kehribar renkleriyle yeni gece görünümü, aydınlık bir gündüz görünümü ve yeni simge.

SOHBET
• Mesaja basılı tutup tepki ver, yanıtla ya da sil.
• Eser önermeden de sohbet başlat, akıştaki paylaşımı arkadaşına gönder.
• Mesajlarda, kişilerde ve gruplarda ara.
• Gruplara yönetici ekle.

ANKETLER
• Sohbette ya da akışta anket aç: bu akşam ne izlesek?

BÖLÜM BÖLÜM KONUŞ
• Dizi ve animede her bölümün kendi yorumları var. O bölüme gelmediysen yorumlar kapalı durur.

ROZETLER
• Bitirdikçe açılan emoji rozetleri. Her yılın tasarımı farklı, sıradakiler sürpriz.

KÜTÜPHANE VE LİSTELER
• Beğendiğin listeyi puanla, kendi listelerine al ya da topluca sıraya ekle.
• Keşfet'te ve aramada birden çok eseri birlikte seç.
• Gideceğin konserleri takvimine ekle.

EDİTÖR
• Fotoğrafının arka planını sil, kendi çıkartmanı yap.
• Yorumlara GIF ve çıkartma ekle.

Ayrıca arama yazarken tamamlıyor, yarım kalan yazıların kaybolmuyor ve birçok hata düzeltildi.
```

### English

```text
Momenta has a whole new look, and a lot more to do with friends.

NEW DESIGN
• A new night look in deep blue and amber, a bright day look and a new icon.

CHAT
• Press and hold a message to react, reply or delete it.
• Start a chat without recommending anything, and send posts from your feed to a friend.
• Search messages, people and groups.
• Add admins to your groups.

POLLS
• Start a poll in a chat or in your feed: what should we watch tonight?

TALK EPISODE BY EPISODE
• Every episode of a show or anime has its own comments. If you haven't reached it yet, they stay hidden.

BADGES
• Emoji badges unlock as you finish things. Each year has its own design, and the next ones are a surprise.

LIBRARY AND LISTS
• Rate lists you like, copy them to your own or add everything to your queue at once.
• Select several titles together in Discover and search.
• Add the concerts you're going to to your calendar.

EDITOR
• Remove the background of your photo and make your own stickers.
• Add GIFs and stickers to comments.

Search now completes as you type, unfinished drafts are kept, and many bugs are fixed.
```

## 2. Google Play: sürüm notu

### tr-TR

```text
Momenta yenilendi!
• Yeni gece ve gündüz görünümü, yeni simge
• Mesajlara tepki, yanıt, silme ve arama
• Sohbette ve akışta anket
• Dizi ve animede bölüm bölüm yorum
• Bitirdikçe açılan, her yıl değişen rozetler
• Listeleri puanla, kendi listelerine al
• Gideceğin konserler takviminde
• Fotoğrafın arka planını sil, kendi çıkartmanı yap
• Arama yazarken tamamlıyor, birçok hata düzeltildi
```

### en-US

```text
Momenta has a new look!
• New night and day themes, new icon
• React to, reply to, delete and search messages
• Polls in chats and in your feed
• Comments for every episode of shows and anime
• Badges that unlock as you finish things, new every year
• Rate lists and copy them to your own
• Your concerts in the calendar
• Remove photo backgrounds and make your own stickers
• Search completes as you type, plus many bug fixes
```

## 3. App Review notuna eklenecek (İngilizce)

```text
What's new in 1.2.0 for user-generated content: polls, message reactions, per-episode comments and direct chats. All of them follow the same safety rules: any message, comment or poll can be reported from its menu (press and hold, or the three dots), users can be blocked from their profile, and reported content is reviewed within 24 hours. Episode comments are hidden until the user reaches that episode or chooses to reveal them.
```

Demo hesabın bilgileri App Store Connect'te duruyor, buraya yazılmaz.

## 4. Google Play: Veri güvenliği formu

Play Console → Uygulama içeriği → Veri güvenliği. Form bütün yayındaki ve testteki sürümleri kapsar; şu an kayıtlı
cevapları görmedim, doldururken bu tabloyla karşılaştır.

### Genel sorular

| Soru | Cevap |
|---|---|
| Gerekli veri türlerinden herhangi birini topluyor ya da paylaşıyor mu? | Evet |
| Toplanan bütün veriler aktarım sırasında şifreleniyor mu? | Evet (HTTPS / şifreli bağlantı) |
| Hesap oluşturma yöntemi | Kullanıcı adı / e-posta ve şifre; Google ya da Apple ile giriş (OAuth) |
| Hesap silme bağlantısı | `https://mymomenta.app/delete-account` |
| Hesabı silmeden veri silme isteği | Evet, aynı adres (Hesabı sıfırla ve tek tek silme anlatılıyor) |
| Bağımsız güvenlik incelemesi rozeti | Hayır |

"Paylaşılıyor" ne demek: Supabase, Sentry, RevenueCat, Anthropic, LiveKit, Expo, Brevo ve Cloudflare bizim adımıza çalışan
hizmet sağlayıcılar, Google'ın tanımında paylaşım sayılmaz. KLIPY kendi hizmetini sunduğu için temkinli davranıp
paylaşım sayıyoruz.

### Veri türleri

Hepsi "toplanıyor" ve "geçici olarak işlenmiyor". Tabloda olmayan türler: **Hayır**.

| Veri türü | Paylaşım | Zorunlu mu | Amaç | Neden |
|---|---|---|---|---|
| Kişisel bilgiler → Ad | Hayır | İsteğe bağlı | Uygulama işlevi, hesap yönetimi | Görünen ad |
| Kişisel bilgiler → E-posta | Hayır | Zorunlu | Uygulama işlevi, hesap yönetimi, sahtekârlık önleme ve güvenlik | Giriş; engelli hesabın e-posta özeti 1 yıl |
| Kişisel bilgiler → Kullanıcı kimlikleri | **Evet (KLIPY)** | Zorunlu | Uygulama işlevi, hesap yönetimi, analiz. Paylaşım: uygulama işlevi | Hesap kimliği, kullanıcı adı; Sentry ve RevenueCat'te kimlik. KLIPY'ye geri çevrilemez özet |
| Kişisel bilgiler → Diğer bilgiler | Hayır | Zorunlu | Uygulama işlevi, sahtekârlık önleme ve güvenlik | Yaş aralığı (doğum tarihi saklanmaz), ülke tercihi |
| Finansal bilgiler → Satın alma geçmişi | Hayır | Zorunlu* | Uygulama işlevi, analiz | Üyelik ve öne çıkarma (RevenueCat) |
| Mesajlar → Diğer uygulama içi mesajlar | Hayır | İsteğe bağlı | Uygulama işlevi, sahtekârlık önleme ve güvenlik | Kişi ve grup sohbeti; uçtan uca şifreli değil |
| Fotoğraf ve videolar → Fotoğraflar | Hayır | İsteğe bağlı | Uygulama işlevi, sahtekârlık önleme ve güvenlik | Profil fotoğrafı, anlık, eser |
| Fotoğraf ve videolar → Videolar | Hayır | İsteğe bağlı | Uygulama işlevi, sahtekârlık önleme ve güvenlik | Kesitler, kendi videosu |
| Ses → Ses kayıtları | Hayır | İsteğe bağlı | Uygulama işlevi | Anlığa ses; sesli oda canlı, kaydedilmez |
| Ses → Müzik dosyaları, Diğer ses dosyaları | Hayır | İsteğe bağlı | Uygulama işlevi | Editörde telefondan seçilen ses dosyası |
| Uygulama etkinliği → Uygulama etkileşimleri | Hayır | Zorunlu | Uygulama işlevi, analiz, kişiselleştirme | Eser sayfası ve sponsorlu kart görüntülenmesi, ekran kullanım sayıları |
| Uygulama etkinliği → Uygulama içi arama geçmişi | **Evet (KLIPY)** | İsteğe bağlı | Uygulama işlevi | Arama metni sunucuya gider; GIF araması doğrudan KLIPY'ye |
| Uygulama etkinliği → Kullanıcının oluşturduğu diğer içerik | Hayır | İsteğe bağlı | Uygulama işlevi, kişiselleştirme, sahtekârlık önleme ve güvenlik | Yorum, eleştiri, liste, anket, konser |
| Uygulama etkinliği → Diğer işlemler | Hayır | İsteğe bağlı | Uygulama işlevi, kişiselleştirme | Kütüphane, puan, beğeni, takip, oy, tepki, oynama süresi |
| Uygulama bilgileri ve performansı → Kilitlenme günlükleri | Hayır | Zorunlu | Analiz | Sentry |
| Uygulama bilgileri ve performansı → Teşhis | Hayır | Zorunlu | Analiz | Sentry; **yeni: ML Kit** (Android'de arka plan silme) |
| Cihaz kimliği veya diğer kimlikler | Hayır | Zorunlu | Uygulama işlevi, analiz | Bildirim anahtarı, Sentry kurulum kimliği; **yeni: ML Kit kurulum kimliği** |

\* RevenueCat kapatılamadığı için kendi rehberi "zorunlu" işaretlemeyi söylüyor.

"Hayır" denecek, karıştırılabilecek türler:
- **Kişiler (rehber):** okunmuyor.
- **Dosyalar ve dokümanlar:** içe aktarma dosyası telefonda okunur, yüklenmez; içindeki eser bilgileri "Diğer işlemler"e girer.
- **Takvim:** telefonun takvimine erişilmiyor; konserler uygulama içindeki takvimde.
- **Kart bilgisi:** Google Play alıyor, biz görmüyoruz.
- **Yüklü uygulamalar, sağlık, SMS, e-posta içeriği, web geçmişi:** yok.
- **Reklam veya pazarlama amacı / reklam kimliği:** yok.

### Karar bekleyen: yaklaşık konum

RevenueCat, IP adresinden ülke çıkardığı için kendi rehberinde "Yaklaşık konum geçerli olabilir" diyor. Google da
IP'den çıkarılan konumu bu türden sayıyor. Dürüst cevap **Evet** (paylaşım yok, zorunlu, amaç: uygulama işlevi). Ama
gizlilik politikamızda bu yazmıyor; ikisi çelişmesin diye şu cümle eklenmeli (onay bekliyor):

- tr, "Satın almalar" maddesine: "RevenueCat, satın alma işlemleri için IP adresinden ülkeni belirleyebilir; kesin konumun alınmaz."
- en, "Purchases": "RevenueCat may use your IP address to determine your country for purchases; your precise location is not collected."

## 5. App Store gizlilik etiketleri

1.2.0 yeni bir veri türü getirmiyor: iPhone'da arka plan silme telefonda (Apple Vision) yapılıyor; anket, tepki, konser
ve bölüm yorumu zaten bildirilen "Kullanıcı içeriği" altında. Yukarıdaki cümle eklenirse "Yaklaşık konum"
(hesaba bağlı, izleme yok, uygulama işlevi) burada da işaretlenmeli.

## Kaynaklar

2026-12-26'da okundu:
- [Google Play Veri güvenliği](https://support.google.com/googleplay/android-developer/answer/10787469) ve
  [hesap silme](https://support.google.com/googleplay/android-developer/answer/13327111)
- [ML Kit veri bildirimi](https://developers.google.com/ml-kit/android-data-disclosure). Arka plan silme adıyla geçmiyor;
  "bütün özellikler" listesine göre dolduruldu.
- [RevenueCat](https://www.revenuecat.com/docs/platform-resources/google-platform-resources/google-plays-data-safety)
- [Sentry](https://docs.sentry.io/security-legal-pii/security/mobile-privacy/). Hazır form cevabı vermiyor; eşleme bizim yorumumuz.

Bu bir hukuki görüş değildir; formu gönderen, cevapların doğruluğundan sorumludur.
