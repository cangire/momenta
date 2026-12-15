-- Kitaplarda çöp kayıtlar (2026-12-15 taraması, 50 kayıt): boyama kitabı / film quiz'i / defter-ürün / bahis spam'i /
-- çizgi roman uyarlaması (arama artık almıyor: openlibrary.ts isJunkBook); aynı kitabın zayıf kopyaları (kapaksız ya da
-- baskı sayısı az olan; Türkçe karakterli başlık kalır); ilgisiz dillerde arama artıkları (Birmanca, Tibetçe, Arapça
-- harf çevirisi). Hiçbiri kütüphane / liste / yorum / gönderide yok (kontrol edildi); yine de bağlantısı olan silinmez.
with bad(ol_work_id) as (values
  ('OL41362514W'), -- çöp: BERNADETTE Fashion Coloring Book Vol. 9
  ('OL26607416W'), -- çöp: Bat Superhero Coloring Book for Kids Ages 3-12
  ('OL26614870W'), -- çöp: Dinosaur Coloring Book for Kids Ages 3-12
  ('OL27214907W'), -- çöp: Halloween Coloring Book for Kids Ages 3-12
  ('OL44864740W'), -- çöp: Kurzgesagt Gratitude Journal
  ('OL44864750W'), -- çöp: Kurzgesagt Health Journal
  ('OL29955386W'), -- çöp: Red Dead Redemption 2 Coloring Book
  ('OL28841726W'), -- çöp: Red Dead Redemption Coloring Book
  ('OL35857300W'), -- çöp: Saving Private Ryan Movie Quiz : Saving Private Ryan Questio
  ('OL35961597W'), -- çöp: Saving Private Ryan Quiz : Saving Private Ryan Trivia Book
  ('OL28918970W'), -- çöp: Saving Private Ryan Quizzes
  ('OL30939091W'), -- çöp: Saving Private Ryan Quizzes : Interesting Things about Savin
  ('OL36326350W'), -- çöp: Saving Private Ryan Quizzes : Questions and Answers about Sa
  ('OL25511560W'), -- çöp: Saving Private Ryan Quizzes : Saving Private Ryan Questions 
  ('OL22178153W'), -- çöp: Saving Private Ryan Trivia
  ('OL30868380W'), -- çöp: Sea Creatures Coloring Book for Kids and Adults
  ('OL3963465W'), -- çöp: Spirited Away Box Set
  ('OL21944115W'), -- çöp: Spirited Away Coloring Book
  ('OL22144062W'), -- çöp: Spirited Away Journal
  ('OL22144063W'), -- çöp: Spirited Away Pencils
  ('OL35289867W'), -- çöp: Suc ve Ceza (Cizgi Roman)
  ('OL22535763W'), -- çöp: Witcher Adult Coloring Book
  ('OL24975397W'), -- çöp: dota 2 bet sites
  ('OL14903386W'), -- kopya: Adjudication Officers' Guide (Northern Ireland)
  ('OL15123071W'), -- kopya: Berserker (Berserker, Bk. 1)
  ('OL3522016W'), -- kopya: Dark Side of the Moon (A Dark-Hunter Novel)
  ('OL26353573W'), -- kopya: Harry Potter ve Sirlar Odasi 2 - Resimli Özel Baski
  ('OL24331772W'), -- kopya: Icimizdeki Seytan
  ('OL24329582W'), -- kopya: Kuyucakli Yusuf
  ('OL12516294W'), -- kopya: L' évolution des exigences linguistiques des familles de fon
  ('OL19721199W'), -- kopya: Madonna in a fur coat
  ('OL42372414W'), -- kopya: Prometheus ereet ; Ar Bersed
  ('OL5354785W'), -- kopya: Star Wars - The Han Solo Trilogy - The Paradise Snare
  ('OL32523626W'), -- kopya: Tarka saṅgraha
  ('OL32560794W'), -- dil: Dimashqīyāt, marābiʻ al-ṭufūlah wa-mahwá al-afʼidah
  ('OL3886549W'), -- dil: Gvamʻʺ puṃ
  ('OL11000852W'), -- dil: Istirātījīyah muqtaraḥah li-maḥw al-ummīyah fī al-Waṭan al-ʻ
  ('OL2318409W'), -- dil: Khyacʻ puṃ praṅʻ saccā puṃ praṅʻ
  ('OL22554908W'), -- dil: Kyokʻ puṃ praṅʻ
  ('OL4871329W'), -- dil: Maḥw al-ummīyah wa-taʻlīm al-kibʼār
  ('OL13560974W'), -- dil: Maḥw al-ummīyah wa-taʻlīm al-kibār
  ('OL39791149W'), -- dil: Maḥw muʼaqqat
  ('OL32301391W'), -- dil: Maḥw āthār al-ʻAmārinah
  ('OL32829958W'), -- dil: Mdos ʼbum dge
  ('OL45472857W'), -- dil: Mō̜ng sathāban ʻudom sưksā nai prathēt ʻŌ̜tsatrēlīa læ Niusī
  ('OL15952652W'), -- dil: Rasa puṃ praṅʻ
  ('OL18224098W'), -- dil: Rvhe Puṃ Toṅʻ Ranʻ ʾOṅʻ Mraṅʻ Cetī toʻ samuiṅʻʺ
  ('OL32397823W'), -- dil: Stag sham nus ldan rdo rjeʼi phyi nang gsang gsum gyi rnam t
  ('OL21025633W'), -- dil: Записки изъ подполья
  ('OL39575262W') -- dil: الكعبة
)
delete from media_items m
using bad
where m.type = 'book'
  and m.metadata->>'ol_work_id' = bad.ol_work_id
  and not exists (select 1 from user_library x where x.media_id = m.id)
  and not exists (select 1 from reviews x where x.media_id = m.id)
  and not exists (select 1 from list_items x where x.media_id = m.id)
  and not exists (select 1 from posts x where x.media_id = m.id)
  and not exists (select 1 from creations x where x.media_id = m.id)
  and not exists (select 1 from memes x where x.media_id = m.id)
  and not exists (select 1 from chat_group_messages x where x.media_id = m.id)
  and not exists (select 1 from recommendations x where x.media_id = m.id);
