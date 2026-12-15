# Google / Apple ile giriş: kurulum

Kod hazır (`apps/mobile/src/lib/oauth.ts`, giriş ekranındaki düğmeler, `delete-account` Apple iptali). Çalışması için
aşağıdaki hesap ayarları gerekiyor. Gizli anahtarlar (istemci sırrı, .p8) yalnızca Supabase panosuna ve Supabase
sırlarına girilir; depoya, sohbete ya da e-postaya yazılmaz.

Supabase dönüş adresi (iki sağlayıcıda da kullanılır):
`https://rehpwcshcvsrjwgoqccy.supabase.co/auth/v1/callback`

## 1. Google

1. [Google Cloud Console](https://console.cloud.google.com/) → proje seç (ya da yeni proje: "Momenta").
2. **OAuth izin ekranı** (Google Auth Platform → Branding):
   - Uygulama adı "Momenta", destek e-postası, logo.
   - Uygulama ana sayfası `https://cangires-team-momenta.expo.app`, gizlilik politikası ve şartlar bağlantıları.
   - Yetkili alan adları: `supabase.co`, `expo.app`.
   - Kapsamlar: yalnızca `openid`, `email`, `profile` (hassas kapsam yok, Google doğrulaması gerekmez).
   - Hedef kitle: **Harici**, sonra **Yayınla** (test modunda yalnızca eklenen test kullanıcıları girebilir).
3. **İstemci kimliği** (Clients → Create client): tür **Web application**.
   - Yetkili yönlendirme URI'si: yukarıdaki Supabase dönüş adresi.
   - Oluşan **Client ID** ve **Client secret**'ı kopyala.
4. Supabase → Authentication → Sign In / Providers → **Google**: aç, Client ID ve Client secret'ı yapıştır, kaydet.

## 2. Apple

Apple Developer hesabında ([developer.apple.com](https://developer.apple.com/account)):

1. **App ID** (`app.momenta.mobile`) → Capabilities → **Sign in with Apple** işaretle, kaydet.
2. **Services ID** (Identifiers → +, "Services IDs"): örneğin `app.momenta.signin`.
   - Sign in with Apple → Configure: birincil App ID `app.momenta.mobile`.
   - Domains: `rehpwcshcvsrjwgoqccy.supabase.co`.
   - Return URL: yukarıdaki Supabase dönüş adresi.
3. **Anahtar** (Keys → +): "Sign in with Apple" seç, App ID'yi bağla, **.p8** dosyasını indir (bir kez inebilir,
   güvenli bir yerde sakla). Key ID'yi not et. Team ID sağ üstte.
4. Supabase → Authentication → Sign In / Providers → **Apple**: aç.
   - Client IDs: Services ID (`app.momenta.signin`).
   - Secret Key: .p8'den üretilen JWT. Depodaki betikle üret, doğrudan panoya kopyalanır (terminalde görünmez):
     ```bash
     npx -y deno@2 run --allow-read --allow-env scripts/apple-client-secret.ts --team <Team ID> --key <Key ID> --client app.momenta.signin --p8 ~/Gizli/AuthKey_XXXX.p8 | pbcopy
     ```
     Sonra Supabase'teki "Secret Key" alanına yapıştır (Cmd+V).
   - **Bu JWT 180 gün geçerli** (`docs/later.md`'de hatırlatma var): süresi dolmadan aynı komutla yenile. Dolarsa Apple
     ile giriş durur.
5. Hesap silinince Apple bağlantısının kaldırılması (App Store kuralı) için Supabase sırları:
   ```bash
   npx -y supabase@latest secrets set APPLE_TEAM_ID=<Team ID> APPLE_KEY_ID=<Key ID> APPLE_SERVICES_ID=app.momenta.signin
   ```
   .p8 içeriğini terminale yazmadan dosyadan ver:
   ```bash
   npx -y supabase@latest secrets set APPLE_PRIVATE_KEY="$(cat /güvenli/yer/AuthKey_XXXX.p8)"
   ```

## 3. Supabase ayarları

- Authentication → URL Configuration → **Redirect URLs** içinde şunlar olmalı (e-posta onayı için muhtemelen var):
  `momenta://auth-callback`, `https://cangires-team-momenta.expo.app/auth-callback`, geliştirme için
  `exp://**/--/auth-callback`.
- Authentication → Sign In / Providers: aynı e-postayla var olan hesap Google / Apple ile girince **aynı hesaba
  bağlanır** (Supabase, sağlayıcı e-postayı doğrulanmış verdiğinde hesapları otomatik bağlar). Apple'ın yönlendirme
  adresiyle (gizli e-posta) gelen kişi yeni hesap açar.

## 4. Deneme sırası

1. Web: giriş ekranında "Google ile devam et" → Google → uygulamaya döner, yeni hesapsa yaş kontrolü ve kullanıcı adı
   ekranı gelir.
2. Telefon (OTA sonrası): aynısı uygulama içi tarayıcıyla. Apple ile giriş de iki platformda tarayıcıda açılır.
3. **Dikkat:** Apple / Google e-postası uygulamadaki bir hesapla aynıysa Supabase girişi o hesaba bağlar, yeni hesap
   açmaz; o hesabı silmek asıl hesabı siler. Deneme için Apple Kimliği ayarlarından (Parola ve Güvenlik → Apple ile
   Giriş) Momenta'yı kaldır, sonra Apple ile girişte **E-postamı Gizle**'yi seç: yeni bir hesap açılır.
4. Apple ile açılan bir deneme hesabını Ayarlar'dan sil → `delete-account` logunda `Apple bağlantısı: revoked`.
   Apple Kimliği ayarlarında (Parola ve Güvenlik → Apple ile Giriş) Momenta artık görünmemeli.

## Notlar

- **Google düğmesi:** Google'ın marka kuralları renkli "G" logosunu istiyor; şu an tek renkli simge var. Resmi logo
  (Google'ın "Sign in with Google" marka sayfasından) `assets/images/` altına eklenince düğmede kullanılabilir.
- **Uygulama içi doğal giriş** (Face ID'li Apple penceresi, Android hesap seçici) yeni yerel paket ve derleme ister;
  ileride bir derlemeyle eklenebilir.
