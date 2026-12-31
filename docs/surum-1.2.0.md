# 1.2.0 yayın planı

`release/1.2.0` dalı açık PR'ların hepsini (#351-#419 #421 ve #422; #352 ve #364 hariç) main ile birleşmiş halde taşır. #352'nin
bordo simgeleri yerine yeni paletle üretilenler var. #364 (ISBNdb) parkta.

## Göndermeden önce karar / onay

- [ ] İşverenin yazılı izni (sürümde abonelik ve tanıtım ödemesi var).
- [ ] 1.1.0'ın Apple sonucu (ya da geri çekme kararı).
- [x] Yeni simge: gece mavisi + kehribar (2026-12-26 onaylandı).
- [x] Renkler: gece mavisi + kehribar, gündüz açık gri + kehribar (2026-12-31 onaylandı; ankette gündüz için limon öndeydi, simge ve geceyle
  aynı kalsın diye kehribar seçildi).
- [x] Gizlilik / KVKK: tepkiler "mesajlara ve önerilere" (tr + en, 2026-12-26 onaylandı ve eklendi).
- [ ] Gizlilik metni: Anthropic satırına kedi Deniz'in cümleleri (tr + en, eklendi; onay bekliyor).
- [ ] Mağaza görselleri: ana sayfa ve asistan artık kedi Deniz'i gösteriyor; bu ekranlar yeniden çekilir (tr + en).
- [ ] Kedi Deniz'in yapay zekâ cümleleri gerçek anahtarla denenir (ton, spoiler, Türkçe); beğenilmezse hazır cümleler yeter.
- [ ] Yayın günü `legal.json` içindeki `updated` tarihini o güne çek, `node scripts/build-legal.mjs`.
- [ ] Telefonda baştan sona deneme (iPhone + Android).
- [ ] Sürüm notlarının onayı (`magaza-1.2.0.md`, taslak hazır).
- [x] Yeni mağaza ekran görüntüleri, Türkçe ve İngilizce (2026-12-31 çekildi; sahibinin Mac'inde
  `store-assets/1.2.0/` ve içindeki `en/`, depoya girmez).
- [ ] Yüklemeden önce takvim görselini (5) iki dilde yenile: "Aralık 2026" yazıyor.
- [ ] Google Play Veri güvenliği formunu doldur (cevaplar `magaza-1.2.0.md` 4. bölümde).
- [ ] App Store gizlilik etiketinde "Yaklaşık konum"u işaretle.
- [ ] EAS derleme onayı (iOS + Android; kota düşük).

## Yayın sırası

1. PR'ı birleştir. İçindeki PR'lar kendiliğinden "merged" olur.
2. Veritabanı: `db push --remote --dry-run --include-all`, 18 migration görünmeli, sonra `--yes`. (Tarihleri yayındaki
   son migration'lardan eski, `--include-all` bu yüzden.) Hemen ardından 3. adım.
3. Edge function'lar. `--no-verify-jwt` ile: availability-watch book-details media-detail media-en-fill moderate-report
   person-releases podcast-years release-calendar steam-callback steam-reviews storage-cleanup username-login
   youtube-refresh. Bayraksız: assistant community creator-ai delete-account deniz discover export-data home media-images
   music-match person reels search steam-link-start steam-sync suggestions upcoming video-match xbox-sync.
   Sonra oturumsuz istek 401 / 403 dönmeli.
4. Eski sürüm (1.1.0) yeni veritabanıyla denenir: giriş, akış, yorum, sohbet, hesap sıfırlama.
5. EAS derlemeleri, TestFlight ve Play kapalı test, sonra mağaza incelemesi. Mağaza görselleri 1.2.0 ile birlikte
   yüklenir, daha önce değil (2026-12-31 kararı): 1.1.0'da yeni tasarım yok.
6. Web, `share-worker` ve `legal-site`; Supabase panelindeki e-posta şablonları (`supabase/templates`).
7. Gerçek bir kapatılmış hesapla giriş ve engelli e-postayla kayıt denemesi (test hesabı).

main'e birleşince 1.1.0'a OTA **gönderilmez**: yeni native modül (fotoğraf kesme) var, parmak izi değişti. 1.1.0 için
düzeltme gerekirse birleştirmeden önceki main'den ayrı dal açılır.

## Birleştirirken düzeltilenler

- Hesap sıfırlama sevilen türleri siliyor (`reset_my_account`, #406 eski halinden kopyalanmıştı).
- `message_preview` fonksiyonlarında `search_path` sabit (#398).
- Yıl özetindeki kapaklar güncelleme tarihine değil bitirme tarihine bakıyor.

## Denenenler (2026-12-26)

- 198 migration yayındaki sırayla bellekte Postgres'e (PGlite) hatasız kuruldu; kural testleri (pgTAP) geçti.
- İstemci 977, sunucu 249 test, tip denetimi, lint.
- Denenmedi: gerçek Supabase, telefon, mağaza derlemesi.
