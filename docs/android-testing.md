# Android kapalı testi (Google Play)

Testçiler tek bir linkten katılır, uygulamayı Play Store'dan kurar ve güncellemeleri otomatik alır.

## Kod tarafı (hazır)
- `apps/mobile/eas.json` → `submit.production.android`:
  - kapalı test kanalı (`track: "alpha"`);
  - anahtar dosyası `apps/mobile/play-service-account.json`. Dosya `.gitignore`'da; depoya ve EAS derlemesine girmez.
- Üretim derlemesi Play'in istediği AAB biçiminde, `production` güncelleme kanalında.
- RevenueCat Android anahtarı (`goog_…`) üretim profilinde tanımlı.

## Senin yapacakların (sırayla)
1. **Uygulama kaydı:** Play Console'da uygulamayı oluştur; paket adı `app.momenta.mobile`.
2. **Zorunlu formlar** (Politika → Uygulama içeriği):
   - gizlilik politikası URL'si;
   - veri güvenliği formu;
   - reklam (yok);
   - hedef kitle (16+);
   - içerik derecelendirmesi;
   - **ön planda çalışan hizmet beyanı:** `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, Reels / video arka planda oynatma için. Kısa bir ekran kaydı isteyebilir.
3. **Testçiler:**
   - Bir Google Grubu aç (ör. momenta-test@googlegroups.com) ve 15 kişiyi ekle. Sonradan kişi eklemek için Console'a girmen gerekmez.
   - Test → Kapalı test → "Alpha" kanalı → Testçiler → bu grubu ekle.
4. **Servis hesabı:** derlemeyi Play'e otomatik yüklemek için.
   - Google Cloud'da bir servis hesabı aç ve JSON anahtarını indir.
   - Play Console → Kullanıcılar ve izinler bölümünde bu hesabı davet et. Yetki: sürümleri yönetme.
   - Dosyayı `apps/mobile/play-service-account.json` olarak kaydet. Anahtarı kimseyle paylaşma.
5. **İlk derleme ve ilk yükleme:**
   ```bash
   cd apps/mobile && npx eas-cli@latest build --profile production --platform android
   ```
   Google, yeni bir uygulamanın **ilk** sürümünü API ile kabul etmiyor. İlk AAB'yi EAS sayfasından indirip Play Console → Kapalı test → Alpha → "Yeni sürüm oluştur" ile elle yükle. Sonraki sürümler:
   ```bash
   cd apps/mobile && npx eas-cli@latest submit --platform android --latest
   ```
6. **İncelemeye gönder:** kapalı test de Google incelemesinden geçer (genelde birkaç saat, ilkinde birkaç gün sürebilir).
7. **Katılım linki:** Kapalı test → Testçiler sayfasındaki "Web'de katıl" linkini testçilere gönder (aşağıdaki mesaj).
8. **Paylaşım linkleri (App Links):** `apps/mobile/public/.well-known/assetlinks.json` hazır. İçindeki parmak izlerini Play Console → Derin bağlantılar sayfası verdi. Web yayınlandıktan sonra o sayfada "Doğrulamayı tekrar kontrol et"e bas. İmza anahtarı değişirse dosyayı aynı sayfadaki önerilen içerikle güncelle.
9. **Bildirimler:** FCM V1 kimlik bilgisi EAS'te tanımlı değilse:
   - `npx eas-cli@latest credentials` → Android → Push Notifications.
   - Firebase'deki servis hesabı anahtarını yükle.

## Yayına çıkma şartı
Kasım 2023'ten sonra açılmış kişisel geliştirici hesaplarında, yayına başvurmadan önce **en az 12 testçinin 14 gün boyunca kesintisiz** kapalı testte kalması gerekiyor. Hesabının bu şarta tabi olup olmadığını Play Console'da gösterge panelinde görürsün. Birkaç kişi çıkarsa 12'nin altına düşmemek için 2–3 yedek testçi ekle.

## Güncellemeler
- **Yalnızca JS / TS değişikliği:** OTA ile anında gider, yeni sürüm yüklemek gerekmez.
  ```bash
  cd apps/mobile && npx eas-cli@latest update --channel production --platform android --environment production --message "…"
  ```
  Önce fingerprint'in Play'deki derlemeyle aynı olduğu kontrol edilir.
- **Yeni paket / yerel değişiklik:** yeni derleme alınır, sonra `eas submit --platform android --latest`. Testçilere Play güncellemesi olarak gelir.

## Testçilere gönderilecek mesaj (taslak)
> Selam! Momenta'nın Android test sürümüne katılman için:
> 1. Bu linke telefonundaki Google hesabınla gir: <katılım linki>
> 2. "Test kullanıcısı ol"a dokun, sonra "Google Play'den indir" linkiyle uygulamayı kur.
> 3. Uygulamayı en az 14 gün silme ve testten çıkma (Google'ın yayın şartı için önemli).
>
> Hata ya da öneri olursa uygulamadaki Ayarlar → Yardım → Geri bildirim gönder bölümünden ya da bana doğrudan yazabilirsin. Teşekkürler!
