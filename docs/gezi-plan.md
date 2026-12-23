# Momenta Gezi: ilk sürüm planı

Durum: **taslak, 2026-12-23.** Kod yazılmadı. Akışın tıklanabilir hali: `docs/prototypes/gezi-rehberi.html`
(fiyatlar, uçuşlar ve gezgin planları örnek; kur ve vize bilgisi 2026-12-23'te resmi kaynaktan).

## 1. Ne yapıyoruz

"Şu kadar param var, nereye gidebilirim, ne yaparım, sonunda bana neye patladı?" sorusunu baştan sona cevaplayan ayrı
bir uygulama. Rakiplerden ayıran kısım **gerçek masraf**: insanların girdiği tutarlar zamanla kendi fiyat kaynağımız olur.

İlk sürümün sınaması gereken tek varsayım: **insanlar gezide masraf giriyor mu?** Girmiyorsa sosyal özellikleri ve yeni
şehirleri büyütmeden önce o ekran değişir.

## 2. İlk sürümün kapsamı

**Var**

| Ekran | İçerik |
|---|---|
| Keşfet | "Bana plan yap" kartı, 20 hazır şehir, bölge süzgeci, arama |
| Bana plan yap | Bütçe, gün, kişi, bölge, ilgi, tempo → en fazla 3 öneri; isteğe bağlı serbest metin (yapay zekâ) |
| Gezgin planları | Gerçekçilik kontrolünden geçen planlar; şehir sayfasında ve önerilerde (6. bölüm) |
| Şehir | Duraklar, vize durumu, tahmini tutar (ekonomik / orta / rahat), elle seçilmiş YouTube videoları |
| Rehberim | Gün gün duraklar, uçak ve otel seçimi, otobüs ve diğerleri elle, plan toplamı |
| Masraf | Hızlı giriş, planla karşılaştırma, "Bana neye patladı" kartı |
| Paylaşım | Webde uygulamasız açılan rehber sayfası, "Kopyala ve düzenle" |
| Hesap | Giriş, profil, engelleme, şikâyet, hesap silme, veri indirme |

Şehirler (20):
- **Yurt içi:** İstanbul, Kapadokya, Antalya, İzmir, Trabzon, Gaziantep, Mardin.
- **Vizesiz yurt dışı:** Tiflis, Batum, Bakü, Saraybosna, Belgrad, Üsküp.
- **Vize gereken:** Roma, Atina, Paris, Barselona, Prag, Budapeşte, Amsterdam.

Prototipte şehir başına 6-9 durak var; yayında en az 20 olmalı. Metinleri biz yazarız, açık / kapalı durumu yayından önce
kontrol edilir. Sonraki şehirler, "hazır rehber yok" çıkan aramalara göre seçilir.

**Yok (sonraya):** ülke damgaları ve ödüller, takip / akış / yorum, uygulama içinde satın alma, ortak düzenleme, harita
üzerinde rota, fiş okuma, Avrupa otobüsü (FlixBus), reklam, ücretli üyelik.

**Çevrimdışı şart:** yurt dışında internet olmayabilir. Masraf ve rehber telefona yazılır, bağlantı gelince eşitlenir.

## 3. Kararlar (önerim)

1. **Ayrı uygulama, aynı depo.** `apps/gezi` (Expo). `pnpm-workspace.yaml` zaten `apps/*` alıyor. Paket kimliği ve ad
   mağazaya gitmeden kesinleşir.
2. **Ayrı hesap, ayrı Supabase projesi.** (Karar: 2026-12-23.) Kullanıcı Gezi'ye ayrıca kaydolur; Momenta hesabı, profili
   ve takipleri taşınmaz. Bir hesabı silmek diğerini etkilemez, hatalı bir migration Momenta'yı bozamaz, yapay zekâ
   harcaması da karışmaz. Bedeli: giriş, hesap silme, veri indirme, şikâyet, engelleme ve yaş kapısı bu projede yeniden
   kurulur; ikinci projenin aylık ücreti açmadan önce Supabase panosundan bakılır. Dosyalar `apps/gezi/supabase`
   altında durur ki Momenta'nın migration ve function dağıtımına karışmasın.
3. **Kod paylaşımı iki adımda.** Bugün ortak parçalar `apps/mobile/src` içinde; `packages/shared` tek dosya. Önce küçük
   parçalar kopyalanır (proje adresi ve anahtarı Gezi'ninkiyle değişir; `supabase.ts`, `oauth.ts`, `age.ts`, `form.tsx`, `date-field.tsx`, `action-menu.tsx`,
   `youtube-player.tsx`). Momenta'nın yeni tasarımı yayınlandıktan sonra ortak pakete taşınır. Şimdi taşımak bekleyen
   sürüme gereksiz risk katar.
4. **Kur:** Avrupa Merkez Bankası'nın günlük kuru (TRY dahil) iş günlerinde bir kez alınır; tatilde son kur kullanılır.
   Bilgi amaçlıdır, ekranda kaynak yazar. **Para:** her masraf kendi para biriminde, tarihiyle ve o günün kuruyla saklanır; sonradan yeniden hesaplanmaz.
5. **Satış yok, yönlendirme var.** Bilet ve otel satıcının sitesinde alınır.
6. **Yapay zekâ rakam üretmez.** Ayrıntı: 5. bölüm.
7. **Kontrolden geçmeyen gezgin planı önerilmez.** Ayrıntı: 6. bölüm.

## 4. Veri

| Tablo | Ne tutar |
|---|---|
| `profiles`, `blocks`, `reports`, `age_checks` | Kendi hesap tabloları; Momenta'dakiyle aynı mantık, ayrı veri |
| `cities` | Şehir, ülke, para birimi, vize notu + kontrol tarihi, tahmin aralıkları + güncelleme tarihi |
| `places` | Durak, tür, neden gidilir, konum, yaklaşık süre, kaynak |
| `city_videos` | Elle seçilmiş YouTube kimlikleri |
| `trips` | Sahip, şehir, tarih, gün, kişi, bütçe, görünürlük (gizli / linki olan / herkese önerilen), son kontrol sonucu, kopyalandığı rehber |
| `trip_stops` | Gün, sıra, durak ya da serbest metin, yapıldı mı |
| `trip_picks` | Seçilen uçak / otel / otobüs: kaynak, fiyat, görüldüğü zaman |
| `trip_expenses` | Tür, tutar, para birimi, kur, tarih, açıklama |
| `price_cache` | Uçak / otel sonuçları; süresi sağlayıcının iznine göre |

- Her tablo satır güvenliğiyle (RLS) açılır. Rehber varsayılan olarak **gizli**.
- Paylaşılan rehberde masraf **ayrıca** açılır; açıklama satırları hiç gösterilmez, yalnızca tür toplamları.
- Kullanıcıya ait tablolar hesapla silinir; Gezi'nin kendi "hesabı sil" ve "verimi indir" işlemleri olur.
- Şikâyet hedefleri: kullanıcı ve plan.
- Topluluk ortalaması ("Roma'da 4 gün ortalama şu") bir şehirde en az 20 gezi olmadan gösterilmez.

## 5. "Bana plan yap"

1. **Kod** bütçeye sığmayan şehirleri eler, tutarı hesaplar, ilgiye göre sıralar. Herkese ücretsiz, yapay zekâsız çalışır.
2. Kullanıcı serbest metin yazdıysa ("çocukla gidiyoruz, çok yürümeyelim") **Claude** yalnızca bizim durak listemizden
   seçer, günlere dizer ve nedenini yazar. Mevcut asistanın modeli (`claude-haiku-5-5`) ile başlanır.
3. Yanıttaki durak kimlikleri listemizle karşılaştırılır, olmayan elenir (asistan bugün aynısını yapıyor). Fiyat hiçbir
   zaman yanıttan alınmaz.
4. Yapay zekâ kapalıysa ya da hata verirse 1. adımın sonucu gösterilir.

Momenta'dan kopyalanacak parçalar: `_shared/ai-gate.ts` (acil durdurma), `_shared/ai-log.ts` (maliyet), `bump_ai_usage`
(günlük hak). Ayrı projede oldukları için sayaç ve günlük sert sınır kendiliğinden ayrı olur; başlangıç sınırı günde 5 $,
kişi başı günde 5 plan. Gezi için ayrı Claude anahtarı kullanılır ki harcama ayrı görünsün.

## 6. Gezgin planları ve gerçekçilik kontrolü

Kullanıcı planını kendi isteğiyle "Başkalarına öner" der; varsayılan kapalı. Kontrol sunucuda yapılır, plan her değişince
yeniden çalışır. Kalan madde kullanıcıya nedeniyle gösterilir.

| Kontrol | Kural (başlangıç) |
|---|---|
| Günler dengeli | Her günde 1-6 durak |
| Temel masraflar | Yol, yemek ve (tek gün değilse) konaklama girilmiş |
| Tutar gerçekçi | Ekonomik tahminin %60'ı ile rahat tahminin %150'si arasında |
| Gezi yapılmış | Durakların en az yarısı "yapıldı" |
| Tekrar yok | Aynı durak iki kez geçmiyor |
| Temiz metin | Link ve telefon yok |

Yayında eklenecekler:
- Aynı gündeki durakların birbirine uzaklığı ve toplam süresi (konum ve süre verisi gerekir).
- Metin moderasyonu (Momenta'daki mevcut moderasyon).
- Akrabada kalan ya da puanla uçanlar için "bu kalem bedavaydı" işareti; yoksa gerçek planlar haksız yere elenir.
- Listemizde olmayan duraklar yönetici onayına düşer.
- Sınırlar, bir şehirde 20 gerçek gezi birikince kendi verimize göre yeniden ayarlanır.

**Nerede önerilir:** arama ekranında, şehir sayfasında ve "Bana plan yap" sonuçlarında: "@kullanıcı bu planı bütçene yakın
fiyata yaptı".
- Bütçe girildiyse kişi başı tutar bütçeyle, girilmediyse şehrin orta tahminiyle karşılaştırılır. %15'e kadar fark "yakın",
  fazlası yüzdeyle yazılır.
- **Rehberler ekranı** ("Paris'e gideceğim, kim neyi kaça yapmış?"): şehir, kişi başı tutar ve süreyle süzülür. Şehir
  seçilince en düşük, ortadaki ve en yüksek tutar yazar; en az 3 gezgin yoksa aralık "tahminimiz" diye gösterilir.
  Rehberin içinde gün gün duraklar ve kişi başı masraf dökümü var, oradan kopyalanır (masraflar kopyalanmaz).
- Eski gezinin tutarı bugünkü fiyat gibi gösterilmez; gezinin ayı ve yılı yanında yazar, 12 aydan eskisi geriye düşer.
- Kullanıcı adı ancak sahibi açarsa görünür, istediği an gizler. Engellenen ve gizli hesapların planı önerilmez.

Sıralama: bütçeye ve ilgiye uygunluk, sonra kopyalanma sayısı. Yeni planlara da yer ayrılır, yoksa hep ilk planlar öne
çıkar. Para ya da üyelik sıralamayı etkilemez. İlk günlerde plan az olacağı için hazır rehberler hep yanında durur;
**uydurma kullanıcı planı yayınlanmaz**.

Kontrol planın makul olduğunu gösterir, doğru olduğunu kanıtlamaz; ekranda "doğrulandı" değil "kontrolden geçti" yazar.

## 7. Dış servisler

| Servis | Ne için | Bilinen | Başlamadan önce |
|---|---|---|---|
| Aviasales Data API (Travelpayouts) | Uçak fiyatı | Önbellekten (2-7 günlük) fiyat; ortaklık programı gerekiyor | Şart sayfaları açılmadı. Uygulamada gösterim, saklama süresi, TRY ve Türkiye çıkışlarının doluluğu |
| LiteAPI (Nuitée) | Otel fiyatı | Deneme anahtarı kartsız; 5000 aramaya 1 rezervasyona kadar arama ücretsiz | Kullanım Şartları, rezervasyonsuz fiyat gösterme, satıcı sitesine yönlendirme mümkün mü |
| OpenStreetMap | Durak konumları | Atıf gerekir | Lisansın veritabanımıza etkisi |
| YouTube oynatıcı | Şehir videoları | Kurallar `third-party-terms.md`'de; elle seçim arama kotası yemez | Video ekranında reklam ve ödül yok |
| Avrupa Merkez Bankası | Döviz kuru | [Kaynak gösterilerek serbest](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html); 2026-12-23: 1 € = 54,95 ₺ | Değiştirilirse belirtilir. TCMB seçilmedi: ticari kullanımda yazılı izin istiyor görünüyor (sayfa açılmadı) |
| obilet / Enuygun | Türkiye otobüsü | Açık API bulunamadı | E-posta ile sorulur; o zamana kadar elle giriş |

- Google Places kullanılmaz: içeriği kalıcı saklanamıyor.
- Site kazıma yok.
- Fiyatın yanında her zaman "yaklaşık, şu tarihte görüldü" yazar.
- **B planı:** başvurular olumsuzsa uçak ve otel de elle girilir, tahminler kendi aralıklarımızdan gelir. Uygulama yine çalışır.

## 8. Yasal ön kontrol

Hukuki görüş değildir.

**Kodla yapılır:** satır güvenliği, hesap silme, veri indirme, şikâyet / engelleme, 13+ yaş kapısı, atıflar, ortaklık
linklerinin yanında "bu linkten komisyon alabiliriz" notu.

**Belgeler (taslağı ben, onayı sen):** Gezi'nin **kendi** gizlilik politikası, KVKK metni, Kullanım Şartları ve hesap silme sayfası; gizlilik ve KVKK metninde gezi tarihi, konaklama ve harcama verisi, yeni
servisler ve Claude'a giden serbest metin; Kullanım Şartları'nda paylaşılan ve herkese önerilen planlar (başkalarının kopyalayabilmesi, kaldırma); `third-party-terms.md`'ye yeni servisler.

**Dışa bağımlı:**
- **Engelleyici (uçak / otel linkleri için):** yalnızca yönlendirme yapmak seyahat acentası belgesi (1618 sayılı Kanun)
  gerektiriyor mu? Hukukçuya sorulacak. Yanıt gelene kadar satıcı linki açılmaz.
- Supabase projesi, Google ve Apple ile giriş ayarları: Gezi için yeniden yapılır (`oauth-setup.md` adımlarıyla), açmak sende.
- Travelpayouts ve Nuitée hesapları: şartları kabul etmek ve hesabı açmak sende.
- App Store gizlilik etiketleri ve Google Play Veri güvenliği formu.
- Vize bilgisi: [Dışişleri Bakanlığı](https://www.mfa.gov.tr/turk-vatandaslarinin-tabi-oldugu-vize-uygulamalari.tr.mfa)
  sayfasından alındı (2026-12-23). Sayfada güncelleme tarihi yok; bu yüzden ayda bir elle kontrol edilir, ekranda kontrol
  tarihi ve "gitmeden önce yeniden bak" yazar. Gürcistan'a bordo pasaport ya da kimlikle gidenlere 1 Ocak 2026'dan beri
  seyahat sigortası zorunlu.

## 9. Sıra

Her aşama kendi başına kullanılabilir biter.

| Aşama | Yapılan | Bitti sayılır |
|---|---|---|
| **0. Doğrulama** | Prototipi 5-10 kişi dener; servis şartları okunur; hukukçuya sorulur | Masraf ekranını en az yarısı "kullanırım" diyor, servis kararı verildi |
| **1. Çekirdek** | `apps/gezi`, yeni Supabase projesi, kayıt ve giriş, hesap silme, tablolar, şehirler, Rehberim, Masraf (çevrimdışı) | Uçak modunda masraf girilip sonra eşitleniyor |
| | *Durum (2026-12-23):* `apps/gezi` hesapsız çalışıyor: şehirler, öneri, rehber düzenleme, masraf, Rehberler ekranı. Gezginler örnek ve yalnızca geliştirme sürümünde görünür. Kalan: Supabase projesi, giriş, eşitleme | |
| **2. Paylaşım** | Web rehber sayfası, kopyalama, masraf kartı görseli, gezgin planları ve kontrolü, şikâyet | Link uygulamasız telefonda açılıyor, gizli rehber açılmıyor, kontrolden kalan plan önerilmiyor |
| **3. Plan önerisi** | Kurallı öneri, sonra yapay zekâ | Uydurma durak ve bütçe aşan öneri testlerden geçemiyor |
| **4. Fiyatlar** | Uçak, sonra otel | Şartlara uygun önbellek; servis kapalıyken elle giriş çalışıyor |
| **5. Deneme sürümü** | TestFlight ve Play kapalı test | Aşağıdaki ölçüler toplanıyor |

- Yeni uygulama ilk iOS / Android derlemesini ister; derleme kotası Momenta ile ortaksa işler biriktirilip tek seferde alınır.
- Momenta'nın 1.1.0 onayı ve yeni tasarım sürümü önceliklidir. Gezi ayrı projede olduğu için hiçbir aşama Momenta'nın
  veritabanına dokunmaz.
- Her değişiklik testiyle gelir; özellikle bütçe hesabı, kur, satır güvenliği ve durak doğrulama.

## 10. Neyi ölçeceğiz

| Ölçü | İlk hedef |
|---|---|
| Rehber açanlardan en az 5 masraf girenler | %30 |
| Bitmiş gezilerden kartı paylaşılanlar | %20 |
| Paylaşılan rehberi açanlardan kopyalayanlar | %10 |
| "Bana plan yap" sonucundan rehber oluşturanlar | %40 |
| Bitmiş gezisini başkalarına önerenler | %15 |

Hedefler tahmindir; ilk 50 geziden sonra gerçek rakama göre düzeltilir. Birinci ölçü %15'in altında kalırsa yeni özellik
eklenmez, masraf girişi yeniden tasarlanır.

## 11. Para kazanma

İlk sürümde ücret yok. Sonra sırasıyla: satıcı linklerinden komisyon (hukukçu yanıtından sonra), günlük hakkın üstünde
yapay zekâ planı, sponsorlu yer (açıkça etiketli, YouTube videosu olan ekranda asla).

## 12. Senden beklenen kararlar

1. ~~Momenta hesabıyla ortak giriş~~ Karar: ayrı hesap (2026-12-23).
2. İlk 20 şehir uygun mu?
3. Uygulamanın adı. (Çalışma adı: Momenta Gezi.)
4. Hukukçuya sormak ve servis hesaplarını açmak. (E-posta taslakları: `gezi-eposta.md`.)
