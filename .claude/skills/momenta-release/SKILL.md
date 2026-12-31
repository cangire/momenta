---
name: momenta-release
description: "Momenta'da PR açarken ve kullanıcı \"Birleştir ve yayınla\" dediğinde izlenecek adımlar (merge, migration, function deploy, fingerprint, OTA, web kontrolü). PR açmadan, birleştirmeden ya da yayınlamadan önce oku."
---

# PR açma

- Her iş kendi dalında: `feat/<kısa-ad>` (düzeltme: `fix/<kısa-ad>`). Ana dal `main`; doğrudan main'e commit yok.
- Commit ve PR başlığı Türkçe, kullanıcının göreceği değişikliği anlatır ("Aramada çoklu seçim: …").
- Yalnızca o işin dosyalarını `git add` ile tek tek ekle; izlenmeyen kişisel dosyalara (`apps/mobile/store/`,
  `docs/api-requests.md`, `docs/google-play.md`) dokunma.
- PR gövdesi: madde madde ne değişti + **"Yayın:"** satırı — yalnızca OTA mı, migration mı, hangi function'lar.
- PR'dan önce: prettier (120), `tsc --noEmit`, değişen dosyalarda eslint, **`pnpm test`** (kökten; istemci jest-expo +
  `packages/shared` + Deno `_shared`, ~5 sn, ağ gerekmez), web'de deneme (veriyi değiştiren düğmeye basmadan), sonra
  **Sentry geliştirme kontrolü** (aşağıda). Yeni bir hata varsa PR'dan önce düzeltilir.
  - Kırılan test davranış değişikliği bilerek yapıldıysa testi güncelle ve PR gövdesinde söyle; değilse kodu düzelt.
  - Saf mantık (`src/lib`, menü hook'ları, `packages/shared`, `_shared`) değişince yanına test ekle:
    `apps/mobile/src/**/__tests__/*.test.ts(x)`, `packages/shared/src/*.test.ts`, `supabase/functions/_shared/*_test.ts`.
  - CI (`.github/workflows/ci.yml`) PR'da aynı kontrolleri çalıştırır; kırmızıysa birleştirme önerilmez.
  - Tetikleyici kuralı değiştiren migration'da `supabase/tests/database/` (pgTAP taslağı) yerelde çalıştırılabilir;
    uzak veritabanına karşı asla.
- PR açıldıktan sonra kullanıcıya "Birleştir ve yayınla" sorusu sorulur; iş sırasında gelen yeni istekler
  yayınlanmamış PR'a değil, yayından sonra yeni dala gider.

# "Birleştir ve yayınla"

Bu söz yalnızca o PR için merge + deploy + OTA onayıdır; başka PR'ları kapsamaz.

1. `gh pr merge <n> --merge`
2. `git checkout main && git pull`; `git rev-parse HEAD origin/main` aynı olmalı.
3. Migration varsa: `npx -y supabase@latest db push --remote --yes` — **OTA'dan önce** (yeni istemci yeni RPC
   parametresini bekler; tersi olursa akış boş görünür).
4. Değişen function'lar: `npx -y supabase@latest functions deploy <ad> --yes` (iç işler `--no-verify-jwt`;
   `_shared` değiştiyse onu kullanan hepsi). Oturumsuz curl: kullanıcı fonksiyonu 401, iç iş 403.
5. Fingerprint **iki platform için ayrı**: `cd apps/mobile && npx eas-cli@latest fingerprint:compare --build-id
   <son iOS / son Android production build id> --environment production --non-interactive` (id:
   `eas build:list --platform <ios|android> --limit 1 --buildProfile production --json`). Eşleşmeyen platforma
   **OTA yapma**: yeni native derleme gerekir, kullanıcıya sor (build kotası az).
6. OTA **iki platforma da** (Play kapalı testindeki Android testçileri de bu güncellemelerle ilerler; 2026-12-16'ya
   kadar yalnızca iOS'a gönderildiği için Android 12 gün geride kalmıştı):
   **Önce `eas.json` production değerlerini ortama aktar** (`--environment` verilince eas-cli `.env`'i okumaz,
   `EXPO_NO_DOTENV=1`. 2026-12-17'de EAS production ortamında yalnızca KLIPY anahtarı vardı, OTA'lar Supabase
   olmadan çıktı ve uygulama "Supabase ayarlanmamış" ekranında kaldı. Aynı gün eas.json production değerleri EAS
   production ortamına da eklendi; aktarma adımı yine yapılır, eas.json'daki bir değer değişirse EAS ortamı da
   güncellenir: `eas env:update`):
   `eval "$(python3 -I -c "import json,shlex;[print('export %s=%s'%(k,shlex.quote(v))) for k,v in json.load(open('eas.json'))['build']['production']['env'].items()]")" && npx eas-cli@latest update --channel production --platform all --message "<PR başlığı>" --environment production --non-interactive`
   (apps/mobile içinden). Yayından sonra `dist/_expo/static/js/{android,ios}/entry-*.hbc` içinde `supabase.co`
   geçtiğini doğrula (`grep -ac supabase.co`; 0 ise yayını hemen düzelt). Çıktıda iki "Runtime version" görünür;
   her biri o platformun son derlemesinin fingerprint'iyle aynı olmalı. Biri uyuşmuyorsa o platformu
   `--platform ios|android` ile ayrı yayınla.
   **Hemen ardından, `dist` silinmeden kod haritalarını Sentry'ye yükle** (apps/mobile içinden; web derlemesi `dist`'i
   siler): `SENTRY_ORG=momenta-ll SENTRY_PROJECT=momenta-mobile SENTRY_URL=https://de.sentry.io/ npx sentry-expo-upload-sourcemaps <klasör>`,
   klasör olarak sırayla `dist/_expo/static/js/ios` ve `dist/_expo/static/js/android` (`dist`'in tamamı web parçalarını da
   tek tek yükler, dakikalar sürer)
   (`SENTRY_AUTH_TOKEN` ister; anahtarda yayın yazma yetkisi olmalı). Yüklenmezse yayın çalışır ama güncelleme alan
   telefonların hataları Sentry'de **ilgisiz dosya ve satırla** görünür: 2026-12-31'e kadar OTA haritaları hiç
   yüklenmemişti, yalnızca mağaza derlemelerininki vardı.
7. Web kontrolü: önizleme sunucusunda ilgili sayfa açılıyor mu (200 / ekran görüntüsü).
8. **Web sitesi yayını** — uygulama kodu değişen her yayında (web, uygulamanın tam sürümüdür). Site
   **mymomenta.app**'te, Cloudflare Worker `momenta-web` (web-host/wrangler.toml) üzerinden sunulur; yayın
   `eas deploy` ile **değil**, wrangler ile (wrangler'a giriş yapılı; ilk deneme zaman aşımına uğrarsa tekrar dene):
   `cd apps/mobile && rm -rf dist && npx expo export -p web && cd ../.. && npx -y wrangler@4 deploy --config web-host/wrangler.toml`.
   Bilgisayar gerekmeden: GitHub → Actions → "Web sitesini yayınla" → Run workflow (`.github/workflows/web-deploy.yml`;
   main'i derler, ayarları ve canlı siteyi kendisi denetler).
   Doğrulama: `mymomenta.app/<sayfa>?v=<n>` (önbellek atlamak için sorgu ekle) yeni hali gösteriyor mu.
   - `npx eas-cli@latest deploy --prod` (expo.app) yalnızca AASA / assetlinks (`/.well-known/*`, paylaşım
     Worker'ı bunları expo.app'ten aktarır) ya da `og.png` değiştiyse; expo.app eski bağlantılar için yedek.
9. **Sentry yayın kontrolü** (aşağıda): yayından önce yeni üretim hatası var mı; varsa kullanıcıya söyle.
10. Kullanıcıya: ne yayınlandı, telefonda nasıl denenir ("uygulamayı kapatıp aç"), denenmeyen kısım varsa açıkça.

# Buluttan yayın (Claude Code bulut oturumu)

Adımlar ve onay kuralı yukarıdakiyle aynı; yalnızca aşağıdakiler değişir. Oturum **`momenta` ortamında** açılmış
olmalı (Default ortamında anahtar yok). Anahtarlar ortamın "Network secrets" bölümünde durur ve isteğe ağda eklenir;
oturum değerlerini göremez. CLI'lar anahtarsız başlamadığı için her komuttan önce yer tutucu değerler verilir:

```bash
export EXPO_TOKEN=proxy-injected CLOUDFLARE_API_TOKEN=proxy-injected \
  SUPABASE_ACCESS_TOKEN="sbp_$(printf '0%.0s' {1..40})" \
  NODE_USE_ENV_PROXY=1 NODE_NO_WARNINGS=1 CI=1 WRANGLER_SEND_METRICS=false
```

- **Hazırlık:** `pnpm install --frozen-lockfile`, sonra bir kez
  `npx -y supabase@latest link --project-ref rehpwcshcvsrjwgoqccy`.
- **Birleştirme (1):** `gh pr merge` çalışmaz: `gh api -X PUT repos/cangire/momenta/pulls/<n>/merge -f merge_method=merge`.
  Taslak PR önce `gh api -X POST repos/cangire/momenta/pulls/<n>/ccr/ready_for_review` ile hazır yapılır.
- **Migration (3):** `db push` ve `migration list` **çalışmaz** (Postgres'e doğrudan bağlantı kapalı). `db query`
  Supabase API'sinden geçtiği için çalışır. Supabase'in migration API'si de kullanılmaz: sürüm numarasını kendisi verir,
  dosya adıyla uyuşmaz. 2026-12-31'de canlıda geri alınan (`rollback`) bir yazmayla denendi. Büyük sürüm (1.2.0) bilgisayardan
  `db push` ile gönderilir; migration'larının bir kısmı canlıdaki son sürümden eski tarihli olduğu için
  `--include-all` gerekir (önce `--dry-run` ile listeye bak).
  1. Bekleyenleri bul: `npx -y supabase@latest db query --remote --read-only "select version from supabase_migrations.schema_migrations order by version desc limit 20"`
     çıktısını `supabase/migrations/` ile karşılaştır.
  2. Her dosyayı **sırayla ve tek tek** gönder; migration ile geçmiş kaydı aynı işlemde yazılır, hata olursa ikisi de
     geri alınır ve sonrakine geçilmez:
     ```bash
     F=supabase/migrations/<sürüm>_<ad>.sql; OUT=$(mktemp --suffix=.sql)
     python3 -I - "$F" > "$OUT" <<'PY'
     import pathlib, sys
     f = pathlib.Path(sys.argv[1]); version, name = f.stem.split("_", 1); sql = f.read_text()
     tag = "$momenta_migration$"
     assert tag not in sql
     print(f"begin;\n{sql}\n;\ninsert into supabase_migrations.schema_migrations (version, name, statements)")
     print(f"values ('{version}', '{name}', array[{tag}{sql}{tag}]);\ncommit;")
     PY
     npx -y supabase@latest db query --remote --yes --file "$OUT"
     ```
     Dosyanın kendisinde `begin` / `commit` ya da `concurrently` varsa bu yol kullanılmaz.
  3. Birinci adımdaki sorguyla sürümün kaydedildiğini, ayrıca değişen tablo ya da fonksiyonun oluştuğunu doğrula.
- **Function (4):** Docker olmadığı için `--use-api` ekle: `npx -y supabase@latest functions deploy <ad> --use-api --yes`
  (iç işlerde yine `--no-verify-jwt`).
- **Kod haritaları (6):** aynı komut, başına `SENTRY_AUTH_TOKEN=proxy-injected` (2026-12-31'de çalıştı). 403 dönerse kayıtlı Sentry anahtarı
  yalnızca okuyabiliyordur; kullanıcıdan yayın yazma yetkili (`project:releases`) anahtar istenir.
- **Web yayını (8):** wrangler buradan **çalışmaz** (dosya yüklemesi 401): Cloudflare yüklemede kısa ömürlü ikinci bir
  anahtar kullanıyor, ortam ise kayıtlı anahtarı onun üstüne yazıyor; `--dry-run` bunu göstermez. Yerine GitHub'daki
  "Web sitesini yayınla" düğmesi: `gh api -X POST repos/cangire/momenta/actions/workflows/web-deploy.yml/dispatches -f ref=main`
  (reddedilirse kullanıcı düğmeye basar).
- **Sentry (9):** `sentry` CLI yok; aynı sorgu API ile (anahtar okuma için; hatayı kapatma bilgisayardan):
  `curl -s "https://de.sentry.io/api/0/projects/momenta-ll/momenta-mobile/issues/?query=is:unresolved%20environment:production&statsPeriod=14d"`
- **Buluttan olmaz:** telefonda deneme sunucusu (`exp://…`) ve mağazaya gönderme (Google Play anahtar dosyası
  bilgisayarda).
- Bir adres `Host not in allowlist` ile reddedilirse o adresi `momenta` ortamına eklemek için kullanıcıdan onay istenir.

# Sentry (proje `momenta-ll/momenta-mobile`; istemci ve function hataları aynı projede)

CLI: `sentry` (oturum açık). Ortamlar: `development` (Metro / Expo Go / web önizleme), `production` (mağaza ve OTA).

- **Geliştirme kontrolü (her PR'dan önce):**
  `sentry issue list momenta-ll/momenta-mobile --query "is:unresolved environment:development age:-3h"`
  Bu oturumda yeni çıkan hataları gösterir: `X is not defined`, `is not a function`, render hataları gerçek kod
  hatasıdır → düzelt. Bilinen gürültü (düzeltme gerektirmez, `sentry issue resolve <ID>` ile kapat):
  yeni dosya eklenirken `UnableToResolveError`, yeni dışa aktarımda canlı yenileme kalıntısı `… is not a function`
  (dosya gerçekten dışa aktarıyorsa), dosya kaydedilirken yarım `TransformError`.
- **Yayın kontrolü (her "Birleştir ve yayınla"da ve her oturumun başında):**
  `sentry issue list momenta-ll/momenta-mobile --query "is:unresolved environment:production" --period 7d`
  Yeni ya da artan hata varsa: `sentry issue view <ID>` ile incele, kullanıcıya kısaca bildir, düzeltmeyi öner.
  Düzeltme yayınlanınca hatayı `sentry issue resolve <ID>` ile kapat (geri döndüğünde Sentry yeniden açar).
- Hata ayrıntılarındaki kişisel veriyi (kullanıcı kimliği dışında) sohbete taşıma; dışarıya gönderme.

Notlar:
- OTA'lar yalnızca güncel runtime'a (1.0.1, build 8) gider; 1.0 (build 6) için düzeltme ayrı daldan yapılır.
- Android OTA ayrıca istenmedikçe yapılmaz.
