# Momenta Gezi: servis ve hukukçu e-postaları (taslak, gönderilmedi)

Köşeli parantezleri doldur, her birini ayrı gönder. Uygulama henüz yok; metinler bunu açıkça söylüyor. Yanıt gelince
sonucu `gezi-plan.md` 7. ve 8. bölüme yaz. Kur için e-posta gerekmiyor: Avrupa Merkez Bankası verisi kaynak gösterilerek
serbestçe kullanılabiliyor.

**Sıra:** önce hukukçu (yanıtı satıcı linklerini belirliyor), aynı gün Travelpayouts ve Nuitée, sonra obilet ve Enuygun.

| Kime | Nereye | Adres durumu |
|---|---|---|
| Hukukçu | [seçtiğin hukukçu] | Turizm ya da bilişim hukuku bilen biri |
| Travelpayouts | support@travelpayouts.com ya da panelindeki destek | Arama sonucundan; kendi sayfası açılmadı, göndermeden önce bak |
| Nuitée (LiteAPI) | hello@nuitee.com ya da nuitee.com/contact | Arama sonucundan; kendi sayfası açılmadı, göndermeden önce bak |
| obilet | Sitedeki iletişim formu, yoksa destek@obilet.com | Bu adres müşteri desteği; iş ortaklığına yönlendirme iste |
| Enuygun | enuygun.com/iletisim formu | İş ortaklığı adresi yazmıyor; yönlendirme iste |

---

## 1. Hukukçuya

**Konu:** Gezi uygulaması için ön görüş (1618 sayılı Kanun, KVKK)

> Merhaba [ad],
>
> Ben [adın soyadın], Momenta (https://mymomenta.app) uygulamasının bağımsız geliştiricisiyim. Yeni bir gezi uygulaması
> planlıyorum, henüz yayında değil. Başlamadan önce görüşünüzü almak istiyorum.
>
> **Uygulama ne yapacak:** Kullanıcı bütçesini ve tercihlerini girecek, şehir ve gün gün plan önerisi alacak. Uçak ve otel
> için yaklaşık fiyat görecek. Satın almak isterse satıcının kendi sitesine yönlendirilecek; rezervasyon, ödeme ve fatura
> tamamen orada olacak. Biz para tahsil etmeyeceğiz, bilet ya da paket tur düzenlemeyeceğiz. Yönlendirmeden komisyon
> alabiliriz.
>
> **Sorularım:**
>
> 1. Yalnızca yönlendirme yapıp komisyon almak, 1618 sayılı Kanun ve Seyahat Acentaları Yönetmeliği kapsamında seyahat
>    acentalığı sayılır mı? İşletme belgesi gerekir mi?
> 2. Yönlendirme komisyonu olmadan yalnızca fiyat göstermek yanıtı değiştirir mi?
> 3. Uçak, otel ve durakları tek planda, toplam tahmini tutarla göstermek "paket tur" olarak değerlendirilebilir mi?
>    Hangi ifadelerden kaçınmalıyım?
> 4. Ödeme sayfası bizim uygulamamızın içinde açılır ama satıcı başka bir şirket olursa (hazır rezervasyon sayfası)
>    değerlendirme değişir mi?
> 5. Komisyonlu bağlantıların yanında nasıl bir reklam / iş birliği açıklaması bulunmalı?
> 6. Kullanıcılar kendi planlarını, gezi süresini ve harcama toplamlarını isterlerse kullanıcı adlarıyla herkese
>    önerebilecek. KVKK açısından aydınlatma ve onay nasıl düzenlenmeli?
> 7. Kullanıcının serbest metin isteği yurt dışındaki bir yapay zekâ servisine gönderilecek. Yurt dışına aktarım için ne
>    yapmalıyım?
> 8. Vize ve sigorta bilgisini Dışişleri Bakanlığı'nı kaynak göstererek yazacağım. Bilgi eskirse sorumluluğum ne olur,
>    nasıl bir uyarı yeterli?
> 9. Bu işi bireysel geliştirici olarak yürütebilir miyim, yoksa şirket kurmam gerekir mi?
>
> En önceliklisi ilk üç soru; yanıtına göre yönlendirme özelliğini açacağım ya da çıkaracağım. Çalışan bir prototip
> gösterebilirim. Ön görüş için ücretinizi ve ne kadar sürede dönebileceğinizi de yazarsanız sevinirim.
>
> Teşekkür ederim,
> [Adın soyadın]
> [telefon / e-posta]

---

## 2. Travelpayouts (Aviasales Data API)

**Konu:** Aviasales Data API: use in a mobile travel planning app

> Hello,
>
> I'm [your name], an independent developer in Türkiye. I'm planning a travel guide app for iOS and Android, mainly for
> users in Türkiye. It is at the prototype stage and has no users yet.
>
> Users enter a budget and preferences, get a trip plan, and see approximate flight prices. To buy, they would tap a link
> that opens Aviasales or the seller's site. We would not sell tickets or take payments.
>
> Before I sign up and build on the Aviasales Data API, could you confirm:
>
> 1. Is the Data API allowed in a mobile app, including before the app has significant traffic?
> 2. May we show cached prices labelled "approximate, seen on [date]", and how long may we store them on our server?
> 3. May we use a price in a trip total even if the user never taps the link?
> 4. Must every price shown carry an affiliate link? We may need to launch without links while we get legal advice.
> 5. Are prices available in TRY, and how good is coverage for departures from Istanbul, Ankara, Izmir and Antalya,
>    including domestic routes?
> 6. Which attribution or logo do you require?
> 7. Do you have bus or hotel partners covering Türkiye with an API or data feed?
> 8. Can an individual developer in Türkiye join and be paid?
>
> Thank you,
> [Your name]
> [email]

---

## 3. Nuitée (LiteAPI)

**Konu:** LiteAPI for a trip planning app: price display and booking options

> Hello,
>
> I'm [your name], an independent developer in Türkiye. I'm planning a travel guide app for iOS and Android. It is at the
> prototype stage and has no users yet.
>
> Users get a trip plan within their budget and choose a hotel option for it. At launch we would like to show approximate
> prices only. Later we would like users to book on a page where you or the hotel is the merchant of record. We do not want
> to take payments ourselves.
>
> Could you help with these questions?
>
> 1. May we show rates or city average prices in a plan without offering booking at launch? How does the 5000:1
>    search-to-book ratio apply if there are no bookings yet?
> 2. How long may we cache rates and price index results on our server?
> 3. The price index is listed at $0.05 per request on the pricing page and $0.02 on the endpoint page. Which is correct?
> 4. Is there a hosted booking page we can link to, with Nuitée as merchant of record? What are the commission terms?
> 5. Who handles cancellations, refunds, invoices and customer support in that case?
> 6. Can an individual developer in Türkiye get a production account and payouts, or is a company or travel licence
>    needed?
> 7. How is hotel coverage in Türkiye, the Balkans, Georgia and Azerbaijan?
> 8. Which rules apply to showing rates below the suggested selling price in a mobile app?
>
> Thank you,
> [Your name]
> [email]

---

## 4. obilet ve Enuygun

Aynı metin, her birine ayrı. Parantezdeki şirket adını değiştir.

**Konu:** Gezi uygulaması için otobüs fiyatı iş birliği

> Merhaba,
>
> Ben [adın soyadın], Momenta (https://mymomenta.app) uygulamasının bağımsız geliştiricisiyim. İnsanların bütçesine göre
> gezi planladığı yeni bir uygulama hazırlıyorum. Şu anda prototip aşamasında, henüz kullanıcısı yok.
>
> Planlarda şehirler arası otobüs seçeneğini de göstermek istiyoruz. Bileti biz satmayacağız; kullanıcı satın almak için
> [obilet / Enuygun] sitesine ya da uygulamasına geçecek. Bununla ilgili birkaç sorum var:
>
> 1. Sefer ve fiyat bilgisi alabileceğimiz bir API ya da veri dosyası sunuyor musunuz?
> 2. Yoksa, kalkış, varış ve tarih seçili şekilde açılan bir arama bağlantısı kullanabilir miyiz?
> 3. Satış ortaklığı programınız var mı, başvuru koşulları nedir?
> 4. Fiyatı "yaklaşık, şu tarihte görüldü" notuyla göstermemize ve kısa süre saklamamıza izin verir misiniz?
> 5. Adınızı ve logonuzu nasıl kullanmamızı istersiniz?
>
> Sitenizden izinsiz veri çekmiyoruz ve çekmeyeceğiz. Bu konuyla iş ortaklığı ekibiniz ilgileniyorsa yönlendirmenizi rica
> ederim.
>
> Teşekkür ederim, iyi çalışmalar.
>
> [Adın soyadın]
> [e-posta]
