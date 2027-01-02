---
name: momenta-dev
description: Momenta'da (Expo + Supabase monorepo) geliştirme, deploy ve telefonda test ederken uyulacak kurallar ve bilinen tuzaklar. Kod yazmadan, paket eklemeden, migration / edge function deploy etmeden ya da kullanıcıya "telefonda dene" demeden önce oku.
---

# Momenta geliştirme notları

Proje: pnpm monorepo — `apps/mobile` (Expo SDK 58, Expo Router, React Compiler açık), `packages/shared`, `supabase/`
(migration'lar + Deno edge function'ları). Kullanıcı iPhone'da **Expo Go** ile dener; Android geliştirici derlemesi var.

## Dosya boyu

- Yeni kod dosyası **400 satırı geçmez** (testler ve `locales` hariç). Yaklaşınca konuya göre parçalara böl; bölmek
  gerçekten olmuyorsa **önce kullanıcıdan onay iste**, onaylanırsa `src/__tests__/file-size.test.ts` listesine ekle.
- Eskiden uzun olan dosyaya (aynı listede) yeni iş eklerken yeni parçayı ayrı dosyaya koy; bölünce listeden çıkar.

## Kullanıcıyla çalışma

- İlgili skill'ler: PR ve yayın → `momenta-release`; arayüz kararları → `momenta-ux`; veri / dış servis içeren iş → önce `momenta-legal`.

- İş adım adım PR'larla ilerler. Kullanıcı telefonda dener, "birleştir" deyince `gh pr merge <n> --merge`, sonra
  `git checkout main && git pull`.
- Cevaplar Türkçe. Kullanıcı "güveniyorsak birleştirelim" der; yine de telefonda denemesini iste.
- Alt ajanlar her zaman `model: "sonnet"` ile (token tasarrufu).
- Kullanıcıya bağlı işleri (hesap açma, anahtar, mağaza ürünü) sona bırak, açıkça listele.
- Sonraya bırakılan her iş (başvuru, e-posta, ertelenen özellik, tarihli kontrol) `docs/later.md`'ye yazılır; iş
  bitince oradan silinir. Kullanıcı "ne kaldı" diye sorarsa önce oraya bak.

### İş bölümü (token tasarrufu)

Uzun tek oturumda her mesaj bütün geçmişi yeniden taşır; bağımsız işler ayrı bağlamda daha ucuzdur. Ama ayrı
bağlam sıfırdan başlar: dosyaları yeniden okur, konuşmadaki kararları bilmez. Bu yüzden:

- **Ana oturumda kalır:** tasarım kararları, kullanıcıyla konuşarak ilerleyen iş, birkaç dosyalık düzeltme,
  "Birleştir ve yayınla".
- **Alt ajana (model: sonnet) gider:** sonucu tek paragrafta dönecek geniş tarama ya da okuma (ör. "hangi
  tablolar export-data'da yok", Sentry hatalarının sınıflandırılması, bir servisin şartlarını okuyup özetleme),
  tanımı net, tekrarlı, çok dosyalı mekanik değişiklik, bitmiş işin bağımsız gözden geçirilmesi.
  Ajana konuşmayı değil, net bir görev ver: hangi dosyalar, ne yapılacak, bitince ne döneceği.
- **Ayrı oturuma gider:** kendi PR'ı olacak, bu konuşmaya dayanmayan yeni özellik. Skill'ler bilgiyi taşıdığı
  için yeni oturum baştan öğrenmez. Aynı dosyalara (özellikle `locales/*`) dokunan iki oturum aynı anda çalışmaz.
- Oturum çok uzadığında ve önceki işler yayınlandığında yeni iş için yeni oturum öner.

## Testler (kural)

Her geliştirmeden sonra (özellik, değişiklik, düzeltme) testler **eklenir ve güncellenir**: değişikliğin etkilediği eski
testler de düzeltilir, eskimiş halde bırakılmaz. Ardından testlerin **hepsi** çalıştırılır, yalnızca yeni olanlar değil:

```bash
pnpm typecheck && pnpm test:client && pnpm test:server
```

Değişen edge function'lar için ek olarak `npx -y deno@2 check --config supabase/tests/deno.json supabase/functions/<ad>/index.ts`.
pgTAP testleri yerelde çalışmaz (Docker yok); CI'daki `db` işi çalıştırır, PR'da sonucuna bakılır.

- **İstemci:** `apps/mobile/src/**/__tests__` (jest-expo, supabase sahte). RNTL v14'te `render` beklenir (`await render`).
- **Edge function mantığı:** `supabase/functions/_shared/*_test.ts` (deno). Test edilecek mantık `index.ts`'ten
  `_shared`'e çıkarılır.
- **RLS, tetikleyici, security definer, yetkiler:** `supabase/tests/database/*.test.sql` (pgTAP).
- **Uçtan uca:** `e2e/` (gerçek tarayıcı, yerel Supabase; CI'daki `e2e` işi). Yeni sayfanın adresi `e2e/sayfalar.test.mjs`'e
  yazılır. Edge function üzerinden giden yeni bir akış burada görünmez; önemliyse `akislar.test.mjs`'e eklenir.
- Test sayıları PR açıklamasına yazılır. Kırmızı ya da atlanmış bir test grubu varsa PR açılmaz.
- Test edilmemiş bir alana dokunulduysa, en azından dokunulan kısım için test eklenir.
- Ekran testleri `apps/mobile/src/__tests__/screens/` altında; **`src/app` altına test koyma**: Expo Router oradaki her
  `.tsx` dosyasını sayfa sayar ve uygulamaya paketler (`src/__tests__/router-dir.test.ts` bunu denetler).
- RNTL v14: `render` ve `fireEvent` asenkron, ikisi de `await` ile; `jest.mock` içinden dış değişkene yalnızca
  `mock` önekiyle ve tembel (getter) erişilir.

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
  Bulut oturumunda `db push` çalışmaz: `momenta-release` → "Buluttan yayın".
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
- `notifications.body` NOT NULL: bildirim üreten her fonksiyonda gövdeyi `coalesce(..., '')` ile ver; yoksa
  tetikleyen işlem (beğeni, yeniden gönderi) sessizce geri alınır ("1 oluyor sonra geri dönüyor").
- Eski istemciler: yayındaki OTA'lar eski RPC imzasını çağırmaya devam eder. Yeni davranışı varsayılanı eski
  davranış olan parametreyle ekle (`p_posts boolean default false`), dönüş tipine sütunu sona ekle.
- Yeni bir hedef türü eklerken (ör. `post`) kontrol listesi: yorum / yeniden gönderi / şikâyet hedefleri,
  silme tetikleyicileri, `on_comment_notify`, bildirim bağlantısı, `moderate-report` TABLE eşlemesi ve
  SPOILER_OK, `admin_reports` / `admin_remove_reported` / `moderation_target_label` (tr + en), istemcide
  `postKey` / `postTarget` / `ReportTarget`.
- Tek seviyeli ağaç (yorum cevabı) gibi kuralları tetikleyiciyle uygula (aynı hedef, tek seviye), istemciye güvenme.

## React Native / Expo tuzakları

- `Link asChild` + `Pressable style={({pressed}) => …}`: stil uygulanmaz → yerleşimi içteki `View`'a koy.
- React Compiler lint: efekt içinde doğrudan `setState` yok (sonucu anahtarla sakla), render sırasında `ref.current`
  okuma yok (sabit işleyici için `useState(() => handler)`), `Date.now()` render'da yok.
- `react/no-unescaped-entities`: JSX metninde `'` → `&apos;`.
- Yeni route dosyası tipli route'larda görünmüyorsa dosyaya `touch`; `_layout.tsx`'te `Stack.Screen` ekle.
- `react-native-webview` tipleri React 19 ile uyuşmaz: `WebView as unknown as ComponentType<WebViewProps & { ref?: Ref<WebView> }>`.
- Prettier: `npx prettier --print-width 120` (varsayılan 80 dosyayı bozar).
  Bazı eski dosyalar 80 sütunla yazılmış (ör. `group/[id].tsx`, `calendar.tsx`, `onboarding.tsx`, `(tabs)/index.tsx`):
  prettier onları baştan biçimlendirir. Çalıştırdıktan sonra `git diff --stat`'a bak; değişikliğinden büyük diff
  çıkan dosyayı geri al ve yalnızca kendi satırlarını elle düzenle.
- Hata yutma yok: `.catch(() => {})` yerine `@/lib/report-error` — arka plan işinde `logError(e, "yer")` (Sentry'ye,
  geçici ağ hataları hariç), kullanıcının başlattığı işlemde `showError(e, "yer", mesaj?)` (Sentry + uyarı).
  Supabase sorguları thenable'dır (`.catch` yok): hata için `.then(ok, (e) => …)` kullan.
- Kontrol: `npx tsc --noEmit` ve `npx eslint <dosyalar>` (apps/mobile içinden), kökten `pnpm test`. Testlerde
  RNTL 14 API'si asenkron: `await renderHook(…)`, `await act(…)`. `apps/mobile/package.json` `scripts` alanına
  ekleme yapma: EAS fingerprint onu sayar, OTA yerine yeni derleme ister (jest ayarı `jest.config.js`'te).
- Ekrana dönünce yenileme: `useFocusEffect(useCallback(..., [deps]))`; dışarıdan yenileme için `version` sayacı
  state'i (eslint-disable satırı deps satırının hemen üstünde).
- TextInput ref tipi: `useRef<ComponentRef<typeof TextInput>>(null)`.
- `Alert.alert` web'de çalışmaz (sessiz geçer); web'de doğrularken Alert'e bağlı akışları ayrıca not et.
- Detay sayfasındaki bir pencereyi başka yerden de açmak gerekirse düğmeden ayır, denetimli bileşen yap
  (ör. `AddToListButton` → `ListPickerSheet`).

## Çözülmüş hatalar (belirti → sebep → çözüm)

Bir hata zor bulunduysa buraya ekle; yeni bir hatada önce belirtiyi burada ara.

- **iPhone'da canlandırılan parça (ör. Momo'nun gövdesi) kayboluyor, web'de sorun yok.** Sebep: `useNativeDriver`'lı
  canlandırma yarıda kesilip stil sabit değere geçince iPhone son kareyi (ör. `opacity: 0`) bırakıyor. Çözüm: parça
  hareketsizken de bir `Animated.Value`'ya bağlı kalsın (`momo-cat.tsx`, `at`; düz çizelgeler `FLAT` ve `FULL`).
  Yakalama: simülatörde jesti rastgele anda kesip video al, kareleri tara; web ve jest bunu göstermez.
- **Jestin ortasında gövde yok, sonra geri geliyor (tırmalama).** Sebep: o jestin kendi gövde resmi var
  (`upright.png`); resim gecikince ya da hata verince jest yine de başlıyordu. Çözüm: `GestureImage`'lerin hepsi
  gelmeden jest başlamaz, hata verirse atlanır (`lib/momo-play.ts`). Yakalama: Metro'da
  `config.server.enhanceMiddleware` ile o resmin isteğini geciktir.
- **`e2e/calistir.sh … | tail` bitmiyor.** Sebep: testler biter ama arkadaki `deno` sunucusu kapanmayıp çıktıyı açık
  tutar. Çözüm: çıktıyı dosyaya yaz, dosyayı oku; kalan `deno` sürecini kapat.

## Tarayıcıda doğrulama

- Önizleme: `.claude/launch.json` → `mobile-web` (port 8081). Mobil boyut: `resize_window` preset `mobile`, bitince `desktop`.
- Kullanıcının web oturumuyla fonksiyon testi (sayfada): localStorage'daki `auth-token`'dan `access_token` alıp `fetch`.
- Kullanıcının verisini değiştiren düğmelere (gönder, ekle, düzenle) **basma**; arayüzü görmekle yetin.
- Basılı tutma: sayfada JS ile öğeye `pointerdown` + `mousedown` gönder, ~1 sn bekle, menü düğmelerini
  `[role=button]` metinleriyle oku. Menüyü "Vazgeç" ile kapat, sonra `resize_window` → `desktop`.
