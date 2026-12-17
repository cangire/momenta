# Veritabanı kural testleri (pgTAP)

Dosyalar:
- `rules.test.sql`: tetikleyici kuralları.
- `privacy.test.sql`: gizli hesap, takip isteği, takip listeleri, kilitli gönderi, kart sayaçları.
- `social_rls.test.sql`: listeler ve paylaşımlar, engelleme / sessize alma, incelemeler ve cevaplar, öneriler ve öneri
  sohbeti.
- `groups_rls.test.sql`: sohbet grupları, üyeler (rol yükseltme dahil), mesajlar, grup etkinlikleri, katılım yanıtları.
- `hygiene.test.sql`: fonksiyon güvenlik temizliği.
- `block_reports.test.sql`: engelleme yöneticiye şikâyet olarak düşer (Apple 1.2).
- `meme_motion.test.sql`: hareketli anlık (kesit / kendi videon) yalnızca Üretici üyelikte.
- Veri doldurma işleri: `momenta_ratings`, `podcast_year`, `steam_reviews`, `game_store_fill`, `book_details`.

CI'daki `db` işi her PR'da bütün migration'ları boş bir yerel Postgres'e (Docker) uygular ve bu dosyaları çalıştırır
(`supabase db start` → `supabase test db`, `supabase/config.jsonc` ile; ~1,5 dk). Böylece hem migration'ların sıfırdan
uygulanabildiği hem de güvenlik kuralları (RLS, tetikleyiciler, security definer fonksiyonlar) sınanır. Yeni bir kural
ya da RLS değişikliği eklerken buraya test yaz.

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
- Yerel yığın `supabase/config.jsonc`'tan kurulur (Postgres 17, canlıyla aynı).
