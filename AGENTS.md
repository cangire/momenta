# Momenta: yapay zekâ araçları için ortak kurallar

Momenta, Türkçe bir medya takip uygulamasıdır (Expo / React Native + Supabase, pnpm monorepo). Depoda aynı anda birden
fazla yapay zekâ aracı çalışabilir; ortak alan GitHub'dır. Ürün, birleştirme ve yayın kararları deponun sahibinindir.

## Önce oku

- `docs/overview.md`: genel yapı.
- `.claude/skills/momenta-dev/SKILL.md`: geliştirme kuralları ve bilinen tuzaklar.
- `.claude/skills/momenta-ux/SKILL.md`: yeni ekran, düğme ya da menüden önce.
- `.claude/skills/momenta-legal/SKILL.md`: veri, dış servis, kullanıcı içeriği, yapay zekâ, ödeme ya da reklam varsa.
- `.claude/skills/momenta-release/SKILL.md`: PR açmadan önce "PR açma" bölümü.
- `apps/mobile/AGENTS.md`: mobil uygulamada kod yazmadan önce.

## Dallar ve PR'lar

1. Güncel `main`'den kendi dalını aç: `feat/<kısa-ad>` ya da `fix/<kısa-ad>` (aracın sana dal adı verdiyse onu kullan).
   `main`'e ve başkasının dalına gönderme yapma; zorla gönderme (force push) kullanma.
2. Henüz yayınlanmamış 1.2.0 sürümünün işleri `release/1.2.0` dalından başlar ve PR oraya açılır.
3. Başlamadan açık PR'lara bak. Aynı dosyalara dokunan varsa işe girişmeden sahibine söyle.
4. Tek PR'da tek iş. Başlık ve açıklama Türkçe; ne değiştiği, neyin denendiği ve neyin denenmediği yazılır. PR taslak açılır.
5. PR'dan önce `pnpm typecheck`, `pnpm lint` ve `pnpm test`. Geçirmek için test silinmez, atlanmaz.

## Sınırlar

- **Birleştirme ve yayın yok.** Canlı veritabanı, sunucu fonksiyonları, uygulama güncellemesi (EAS), web sitesi ve
  mağazalara dokunma. Tek istisna: sahibi o PR için açıkça "Birleştir" ya da "Birleştir ve yayınla" derse, adımlar
  `momenta-release` kılavuzundan izlenir.
- **Depo herkese açık.** Anahtar, kişisel bilgi, yazışma ya da özel not ekleme.
- Emin olmadığın ürün kararını tahmin etme, sahibine sor.
