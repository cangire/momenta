-- TASLAK (çalıştırılmadı): migration'lardaki kritik kurallar. Bkz. README.md — yalnızca yerel `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Kullanıcılar: auth.users → profiles (profiles.id auth.users'a bağlı).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into profiles (id, username) values
  ('00000000-0000-0000-0000-00000000000a', 'test_a'),
  ('00000000-0000-0000-0000-00000000000b', 'test_b')
on conflict (id) do nothing;

-- Eserler: A'nın ve B'nin birer eseri.
insert into creations (id, user_id, kind, title, description, link_url) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', 'article', 'Eser A',
   'Açıklama en az on karakter', 'https://example.com/a'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000b', 'article', 'Eser B',
   'Açıklama en az on karakter', 'https://example.com/b');

-- 1) Kendi eserini sabitleme (profiles_check_pinned) -----------------------------------------------------------
select lives_ok(
  $$ update profiles set pinned_creation_id = '00000000-0000-0000-0000-0000000000c1'
     where id = '00000000-0000-0000-0000-00000000000a' $$,
  'kendi eserini sabitleyebilir');
select throws_ok(
  $$ update profiles set pinned_creation_id = '00000000-0000-0000-0000-0000000000c2'
     where id = '00000000-0000-0000-0000-00000000000a' $$,
  'Yalnızca kendi eserini sabitleyebilirsin',
  'başkasının eserini sabitleyemez');
delete from creations where id = '00000000-0000-0000-0000-0000000000c1';
select is(
  (select pinned_creation_id from profiles where id = '00000000-0000-0000-0000-00000000000a'), null,
  'eser silinince sabitleme kalkar');

-- 2) Tek seviye yorum cevabı (comments_check_parent) ------------------------------------------------------------
insert into comments (id, target_type, target_id, user_id, body) values
  ('00000000-0000-0000-0000-0000000000d1', 'creation', '00000000-0000-0000-0000-0000000000c2',
   '00000000-0000-0000-0000-00000000000a', 'Ana yorum');
select lives_ok(
  $$ insert into comments (id, target_type, target_id, user_id, body, parent_id, is_critique) values
     ('00000000-0000-0000-0000-0000000000d2', 'creation', '00000000-0000-0000-0000-0000000000c2',
      '00000000-0000-0000-0000-00000000000b', 'Cevap', '00000000-0000-0000-0000-0000000000d1', true) $$,
  'ana yoruma cevap verilebilir');
select is(
  (select is_critique from comments where id = '00000000-0000-0000-0000-0000000000d2'), false,
  'cevap eleştiri olarak işaretlenemez');
select throws_ok(
  $$ insert into comments (target_type, target_id, user_id, body, parent_id) values
     ('creation', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a', 'Cevaba cevap',
      '00000000-0000-0000-0000-0000000000d2') $$,
  'Bu yoruma cevap verilemez',
  'cevaba cevap verilemez (tek seviye)');
select throws_ok(
  $$ insert into comments (target_type, target_id, user_id, body, parent_id) values
     ('meme', '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a', 'Başka hedef',
      '00000000-0000-0000-0000-0000000000d1') $$,
  'Bu yoruma cevap verilemez',
  'cevap ana yorumla aynı hedefte olmalı');
delete from comments where id = '00000000-0000-0000-0000-0000000000d1';
select is(
  (select count(*)::int from comments where id = '00000000-0000-0000-0000-0000000000d2'), 0,
  'ana yorum silinince cevapları da silinir');

-- 3) notifications.body NOT NULL: notify'a boş gövde verilirse tetikleyen işlem geri alınır ---------------------
-- Bildirim üreten her fonksiyon gövdeyi coalesce(..., '') ile vermeli. Bu test kuralın kendisini belgeler;
-- yeni bir bildirim fonksiyonu eklenince onun boş metinli hedefle (ör. yalnızca görselli gönderi) testi buraya eklenir.
select throws_ok(
  $$ select notify('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
                   'like', 'Başlık', null, null) $$,
  '23502',
  null,
  'gövdesiz bildirim NOT NULL hatası verir (çağıran coalesce kullanmalı)');

select * from finish();
rollback;
