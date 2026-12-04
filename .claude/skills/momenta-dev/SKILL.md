---
name: momenta-dev
description: Momenta'da (Expo + Supabase monorepo) geliştirme, deploy ve telefonda test ederken uyulacak kurallar ve bilinen tuzaklar. Kod yazmadan, paket eklemeden, migration / edge function deploy etmeden ya da kullanıcıya "telefonda dene" demeden önce oku.
---

# Momenta geliştirme notları

Proje: pnpm monorepo — `apps/mobile` (Expo SDK 58, Expo Router, React Compiler açık), `packages/shared`, `supabase/`
(migration'lar + Deno edge function'ları). Kullanıcı iPhone'da **Expo Go** ile dener; Android geliştirici derlemesi var.

## Kullanıcıyla çalışma

- İş adım adım PR'larla ilerler. Kullanıcı telefonda dener, "birleştir" deyince `gh pr merge <n> --merge`, sonra
  `git checkout main && git pull`.
- Cevaplar Türkçe. Kullanıcı "güveniyorsak birleştirelim" der; yine de telefonda denemesini iste.
- Alt ajanlar her zaman `model: "sonnet"` ile (token tasarrufu).
- Kullanıcıya bağlı işleri (hesap açma, anahtar, mağaza ürünü) sona bırak, açıkça listele.
- Sonraya bırakılan her iş (başvuru, e-posta, ertelenen özellik, tarihli kontrol) `docs/later.md`'ye yazılır; iş
  bitince oradan silinir. Kullanıcı "ne kaldı" diye sorarsa önce oraya bak.

## Dış servislerin şartları

- Bir dış API'nin verisini ya da YouTube oynatıcısını kullanan her değişiklikten önce `docs/third-party-terms.md`
  oku: her servis için durum (uygun / bekliyor / uygun değil) ve koda dökülmüş kurallar orada. Şart ya da sağlayıcı
  yanıtı değişince o dosyayı güncelle.

## Telefonda deneme: yenile mi, kapat-aç mı?

| Değişiklik | Kullanıcıya söyle |
|---|---|
| Yalnızca JS / TS kodu | "Uygulamayı yenile (salla → Reload)" |
| **Yeni paket** (`npx expo install …`), özellikle native modül (webview, datetimepicker, purchases…) | "**Expo Go'yu tamamen kapatıp yeniden aç**" — yenileme yetmez |
| Geliştirme sunucusu yeniden başlatıldı | "Expo Go'yu kapatıp aç" |
| `app.json` / config plugin | Expo Go'da etkisiz olabilir; geliştirici derlemesi gerekebilir |

**Yeni native modül eklerken** (iPhone'da geliştirici derlemesi var): modülü doğrudan `import` etme; eski derlemede
`Cannot find native module …` ile bütün uygulama çöker. `requireOptionalNativeModule("…")` (from `expo`) ile varlığını
kontrol edip dinamik `import()` kullan (örnek: `src/lib/orientation.ts`), sonra kullanıcıya yeni `eas build` komutunu ver.

Bilinen belirtiler (kod hatası **değil**, canlı yenileme kalıntısı): `Cannot find native module 'ExpoAsset'`,
`Tried to register two views with the same name RNCWebView`, `Cannot convert undefined value to object` (paylaşılan
paketteki yeni bir dışa aktarım). Önce pakette tek kopya olduğunu doğrula, sonra kapat-aç öner; olmazsa "Clear cache".

Yeni paket ekledikten sonra: geliştirme sunucusunu yeniden başlat (`preview_stop` + `preview_start mobile-web`),
iOS paketini derlet:
```bash
U=$(curl -s -H "expo-platform: ios" -H "accept: application/json" http://localhost:8081/ | python3 -c "import sys,json; print(json.load(sys.stdin)['launchAsset']['url'])"); curl -s "$U" -o /dev/null -w "%{http_code}\n"
```

## Supabase

- Migration: `npx -y supabase@latest db push --remote --yes`. Veri değiştiren sorgular CLI'dan çalışmaz → migration yaz.
- Okuma: `npx -y supabase@latest db query --remote --read-only "<sql>"` (yetki gerektiren fonksiyonları çağıramaz;
  gövdeyi elle çalıştırarak test et).
- Yeni enum değeri **ayrı migration dosyasında** (aynı işlemde kullanılamaz).
- Dönüş tipi değişen fonksiyon: `drop function …` + `create function …`, sonra `revoke … from public, anon; grant … to authenticated`.
- SQL fonksiyon gövdesi oluşturulurken doğrulanır: başvurduğu tablo daha önce oluşturulmuş olmalı.
- Function deploy: `npx -y supabase@latest functions deploy <ad> --yes`.
  - Gece işleri ve `send-push`, `revenuecat-webhook`: **`--no-verify-jwt`** ile (gizli başlık `x-internal-secret` /
    Authorization ile korunur). Diğerleri bayraksız (oturum ister).
  - `_shared/*` değişince onu kullanan bütün fonksiyonları yeniden deploy et.
  - Deploy sonrası: oturumsuz `curl` → 401 (kullanıcı fonksiyonları) / 403 (iç işler) beklenir.
- Herkese açık okunabilen tablolarda (`user_library`, `reviews`, `profiles`) sayım / sorguya **mutlaka
  `.eq("user_id", …)`** ekle; RLS herkesinkini döndürür.
- `supabase.auth.signOut({ scope: "local" })` da sunucuda o oturumun yenileme anahtarını **iptal eder**. Hesap
  değiştirmede kayıtlı hesabı korumak için çıkış yapma; `AuthProvider.setAddingAccount(true)` ile yalnızca giriş
  ekranını göster.
- İstemcinin değiştirmemesi gereken sütunlar için tetikleyici kullan (sütun bazlı revoke tablo yetkisi varken işe yaramaz).

## React Native / Expo tuzakları

- `Link asChild` + `Pressable style={({pressed}) => …}`: stil uygulanmaz → yerleşimi içteki `View`'a koy.
- React Compiler lint: efekt içinde doğrudan `setState` yok (sonucu anahtarla sakla), render sırasında `ref.current`
  okuma yok (sabit işleyici için `useState(() => handler)`), `Date.now()` render'da yok.
- `react/no-unescaped-entities`: JSX metninde `'` → `&apos;`.
- Yeni route dosyası tipli route'larda görünmüyorsa dosyaya `touch`; `_layout.tsx`'te `Stack.Screen` ekle.
- `react-native-webview` tipleri React 19 ile uyuşmaz: `WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>`.
- Prettier: `npx prettier --print-width 120` (varsayılan 80 dosyayı bozar).
- Kontrol: `npx tsc --noEmit` ve `npx eslint <dosyalar>` (apps/mobile içinden).

## Tarayıcıda doğrulama

- Önizleme: `.claude/launch.json` → `mobile-web` (port 8081). Mobil boyut: `resize_window` preset `mobile`, bitince `desktop`.
- Kullanıcının web oturumuyla fonksiyon testi (sayfada): localStorage'daki `auth-token`'dan `access_token` alıp `fetch`.
- Kullanıcının verisini değiştiren düğmelere (gönder, ekle, düzenle) **basma**; arayüzü görmekle yetin.
