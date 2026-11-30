# TestFlight'a çıkış

## Kod tarafı (hazır)
- `eas.json` production profili: Supabase adresi / anahtarı, RevenueCat anahtarları, Sentry DSN, `autoIncrement` (build numarası EAS'te).
- Sentry kaynak haritası yüklemesi (`SENTRY_AUTH_TOKEN` EAS ortamında).
- Universal Links (`applinks:cangires-team-momenta.expo.app`), App Links (Android).

## Senin yapacakların (sırayla)
1. **PR zincirini birleştir** (#110 → #116), sonra `main`'den build al.
2. **Edge fonksiyonlarını deploy et** (hata takibi sarmalayıcısı, bölgesel platformlar, Android kanalları):
   `npx -y supabase@latest functions deploy` (doğrulamasız fonksiyonlar `--no-verify-jwt` ile).
3. **Sunucu hata takibi**: `npx -y supabase@latest secrets set SENTRY_DSN=<mobil DSN ile aynı>`.
4. **Web sayfaları** (paylaşım bağlantıları + AASA): `cd apps/mobile && npx expo export -p web && npx eas-cli@latest deploy --prod` → `cangires-team-momenta.expo.app`.
5. **Yasal metinler**: `src/constants/legal.json` içindeki `[iletişim e-postası]`, `[Ad Soyad / şirket unvanı]`, `[adres]` alanlarını doldur; `legal-site/`'ı yayınla, gizlilik URL'sini App Store Connect'e yaz.
6. **Şifre sıfırlama e-postası şablonu**: Supabase → Auth → Email Templates (`supabase/templates/reset-password.html`).
7. **App Store Connect**: App Privacy (toplanan veri: e-posta, kullanıcı içeriği, kimlik; izleme yok), yaş derecelendirmesi (kullanıcı içeriği → 12+/17+), destek URL'si, ekran görüntüleri, abonelik / tek seferlik ürünleri sürüme ekle.
8. **RevenueCat**: ürünleri entitlement'lara bağla.
9. **Build + gönder**: `cd apps/mobile && npx eas-cli@latest build --profile production --platform ios --auto-submit`.
10. TestFlight'ta "Test Information" doldur, iç test grubuna kendini ekle.

## Android (sonra)
- Play Console uygulaması, RevenueCat Android anahtarı (şu an `test_`), FCM V1 kimlik bilgisi EAS'e (`eas credentials`).
- `apps/mobile/public/.well-known/assetlinks.json`: paket `app.momenta.mobile` + imza SHA-256 parmak izi.
