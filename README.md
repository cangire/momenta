# Momenta

Film, dizi, anime, oyun ve kitap kütüphanelerini tek yerde toplayan, sosyal öneri odaklı mobil uygulama.

## Yapı

| Klasör | İçerik |
|---|---|
| `apps/mobile` | Expo (React Native) uygulaması — iOS & Android |
| `packages/shared` | Ortak tipler ve API istemcileri |
| `services/worker` | Arka plan işleri (Steam senkronu, fiyatlar) |
| `supabase` | Veritabanı migration'ları, edge function'lar |

## Başlarken

```bash
pnpm install
pnpm dev        # Expo'yu başlatır, telefondaki Expo Go ile QR kodu okut
pnpm typecheck
```

`.env.example` dosyasını `.env` olarak kopyalayıp anahtarları doldur.

Sunucu testlerini çalıştırmak için Deno 2 kurulu olmalıdır. `pnpm test:server`, CI ile aynı Deno test kapsamını yerel Deno kurulumu üzerinden çalıştırır.

## Yol haritası

- **Faz 0** — Kurulum (monorepo, Expo, Supabase, CI)
- **Faz 1** — MVP: giriş, birleşik arama, içerik sayfası, "nerede izlenir", kütüphane, puan/yorum, Steam içe aktarma
- **Faz 2** — Sosyal: takip, akış, arkadaşa öneri, bildirim, moderasyon
- **Faz 3** — Fiyatlar: oyun fiyat karşılaştırma, abonelik tablosu
- **Faz 4** — Keşif önerileri, beraber izleme odaları
- **Faz 5** — Edit/GIF alanı

Veri kaynakları: TMDB, AniList, IGDB, Steam Web API, Open Library, IsThereAnyDeal.
