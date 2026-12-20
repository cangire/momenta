---
name: momenta-legal
description: "Momenta'da veri toplayan / saklayan / paylaşan, dış API ya da servis ekleyen, kullanıcı içeriği, yapay zekâ, ödeme ya da reklam içeren bir işe başlamadan önce yapılacak hukuki ön kontrol. Kod yazmadan önce oku."
---

# Ne zaman

İş şunlardan birine dokunuyorsa kod yazmadan önce bu kontrol yapılır ve sonucu kullanıcıya sunulur:
yeni dış servis / API / SDK · yeni kişisel veri (toplama, saklama, başkasına gösterme, dışarı gönderme) ·
yeni kullanıcı içeriği türü · yapay zekâya veri gönderme · ödeme, üyelik, sponsorlu içerik, reklam · yaş / çocuk.

# Kontrol listesi

1. **Dış servis şartları** (`docs/third-party-terms.md`): şartlar okundu mu, ticari kullanım izinli mi, atıf /
   logo, önbellek ve saklama süresi, gösterim kuralları (ör. YouTube'da oynatıcı önüne bir şey konmaz, TMDB 6 ay).
   Okunmadıysa önce oku ve belgeye yaz.
2. **Gizlilik politikası ve KVKK aydınlatma** (`apps/mobile/src/constants/legal.json`, tr + en): veri türü, amaç,
   veri işleyen servis (işleyenler listesi), yurt dışı aktarım, saklama süresi, kimlerin görebildiği.
   Metin değişince `updated` tarihi güncellenir.
3. **Kullanım şartları**: yeni içerik türü, üyelik / ödeme kuralları.
4. **Kullanıcı hakları**: yeni tablo hesap silmede siliniyor mu (`on delete cascade`), veri dışa aktarmaya
   (`export-data` TABLES) eklendi mi.
5. **Kullanıcı içeriği** (Apple 1.2): şikâyet hedefi, moderasyon, engelleme / sessize alma kapsamı, spoiler.
6. **Mağaza formları**: App Store gizlilik etiketleri ve Google Play Veri güvenliği formu değişiyor mu
   (yeni veri türü ya da yeni amaç varsa).
7. **Yaş**: 13+ yaş kapısı (`age-check`: önce Apple / Google yaş sinyali, yoksa doğum yılı) yeni özelliği kapsıyor mu;
   13 altı hesap sosyal özellikleri kullanamaz.
8. **Kampanya / pazarlama iletisi** (e-posta, push, SMS ile üyelik, indirim, yeni özellik ya da sponsorlu içerik
   tanıtımı; 6563 sayılı Kanun ve Ticari İletişim Yönetmeliği):
   - Önceden onay: kayıt onayından ve Kullanım Şartları'ndan **ayrı**, varsayılanı **kapalı** bir onay kutusu ya da
     ayar ("Kampanya ve yeniliklerden haberdar olmak istiyorum"). Onay yoksa gönderim yok.
   - Kayıt: onayın tarihi, kanalı (e-posta / push / SMS) ve metni saklanır; geri alınınca tarihi tutulur. Ret tek
     dokunuşla (ayarlardan ve her e-postadaki "aboneliği bırak" bağlantısıyla) ve ücretsiz yapılır, en geç 3 iş günü
     içinde işlenir.
   - Her iletide gönderenin kimliği ve iletişim bilgisi olur; konu satırı içerikle tutarlıdır.
   - İYS (İleti Yönetim Sistemi): ticari ileti gönderecek hizmet sağlayıcı İYS'ye kaydolur, onaylar oraya yüklenir ve
     göndermeden önce İYS'den kontrol edilir. Bireysel geliştirici olarak kayıt şartı ve istisnalar için hukukçuya sor.
   - Onay toplamak için de kanal önceden izin gerektirir: onay isteyen ilk mesaj bile izinsiz e-posta ya da SMS ile
     gönderilemez; onay uygulama içinde istenir.
   - KVKK: pazarlama amacı aydınlatma metnine ve gizlilik politikasına eklenir; e-posta servis sağlayıcısı
     (Resend vb.) veri işleyenler listesine ve `docs/third-party-terms.md`'ye yazılır.
   - Kapsam dışı: kullanıcının kendi takip ettiği şeylerin bildirimleri (çıkış, fiyat alarmı, mesaj, kendi başvurusu)
     ve hesap / güvenlik / ödeme e-postaları (şifre kodu, makbuz). Bunların içine tanıtım eklenirse ticari ileti olur.
9. **Ödeme**: yeni ücretli ürün ya da ödeme yeri `PurchaseInfo` (satıcı, vergi dahil fiyat, hizmetin başlaması, iade,
   şikâyet yolu) ve fiyat / yenileme / iptal bilgisini ödeme düğmesinin yanında gösterir.
10. **Supabase RLS**: yeni tablo `enable row level security` ile açılır; politikası yoksa yalnızca sunucu erişir.

# Sonucu sunma

Her bulguyu üç gruptan birine koy ve kod yazmadan önce kullanıcıya göster:
- **Kodla yapılır (ben):** dışa aktarma, silme, moderasyon, atıf gibi.
- **Belge güncellemesi (ben yazarım, sen onaylarsın):** gizlilik / KVKK / şartlar metni, third-party-terms.
- **Dışa bağımlı (sen ya da üçüncü taraf):** sağlayıcı izni, mağaza formu, sözleşme, hukukçu görüşü.
  Bunlar `docs/later.md`'ye yazılır; izin gerekiyorsa özellik izin gelene kadar büyütülmez.
Dışa bağımlı ve engelleyici bir madde varsa işe başlamadan kullanıcının kararı beklenir.

- Sağlayıcılara yapılmamış bir şey vaat edilmez; e-posta / form kullanıcı adına gönderilmez (taslak yazılır).
- Bu bir hukuki görüş değildir; emin olunamayan konuda (sözleşme yorumu, KVKK yurt dışı aktarım şartları)
  hukukçuya danışmayı öner.
