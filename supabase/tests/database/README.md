# Veritabanı kural testleri (pgTAP) — TASLAK

Dosyalar: `rules.test.sql` (tetikleyici kuralları), `privacy.test.sql` (gizli hesap, takip isteği, takip listeleri,
kilitli gönderi, kart sayaçları).

Bu klasördeki `*.test.sql` dosyaları **henüz çalıştırılmadı** ve `pnpm test` / CI'ya bağlı değil.
Migration'lardaki "istemciye güvenme" kurallarını (tetikleyiciler) yerel bir Postgres'te sınamak için öneri.

## Neden

`pnpm test` istemci ve edge function mantığını sınar; tetikleyicilerle uygulanan kurallar (tek seviye yorum cevabı,
yalnızca kendi eserini sabitleme, `notifications.body` NOT NULL) yalnızca veritabanında görülür. Bir migration bu
kuralları bozarsa ilk belirti telefonda "1 oluyor sonra geri dönüyor" gibi sessiz bir hata olur.

## Nasıl çalıştırılır (yalnızca yerelde)

Docker gerekir; **uzak veritabanına (`--remote`) asla karşı çalıştırma**: testler kullanıcı ve satır ekler.

```bash
npx -y supabase@latest start          # yerel Postgres + bütün migration'lar
npx -y supabase@latest test db        # supabase/tests/database/*.test.sql (pgTAP)
npx -y supabase@latest stop
```

Her dosya `begin … rollback` içinde çalışır; hiçbir şey kalıcı olmaz.

## Dikkat

- `notify()` `net.http_post` ile **üretimdeki** `send-push` adresini dürter (URL migration'da sabit). Yerel testte bu
  istek gider ama gizli başlık olmadığı için 403 alır ve hiçbir şey göndermez. Daha temiz çözüm: test başında
  `net.http_post`'u bir saplama ile değiştirmek ya da URL'yi bir ayardan okumak (ayrı iş).
- CI'ya eklemek için GitHub Actions'ta `supabase start` (Docker, ~2-3 dk) gerekir; gizli anahtar gerekmez. Taslak
  yerelde yeşile döndükten sonra `ci.yml`'ye ayrı bir iş olarak eklenebilir.
