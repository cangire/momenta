-- İçerik adı tercihi: loc_title X-Title-Mode başlığına göre (20261218000000_title_mode).
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);


select set_config('request.headers', '{"accept-language":"tr"}', true);
select is(loc_title('The Godfather', '{"orig_title":"The Godfather","local_title":"Baba","en":{"title":"The Godfather","local_title":"The Godfather Part I"}}'::jsonb), 'The Godfather', 'auto: film orijinal adıyla');
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire","en":{"title":"Harry Potter and the Goblet of Fire"}}'::jsonb), 'Harry Potter ve Ateş Kadehi', 'auto: kitap Türkçe baskıyla');

select set_config('request.headers', '{"accept-language":"tr","x-title-mode":"local"}', true);
select is(loc_title('The Godfather', '{"orig_title":"The Godfather","local_title":"Baba","en":{"title":"The Godfather","local_title":"The Godfather Part I"}}'::jsonb), 'Baba', 'local: film Türkçe adıyla');
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire","en":{"title":"Harry Potter and the Goblet of Fire"}}'::jsonb), 'Harry Potter ve Ateş Kadehi', 'local: kitap Türkçe');
select is(loc_title('Dune', '{}'::jsonb), 'Dune', 'local: yerel ad yoksa kayıtlı ad');

select set_config('request.headers', '{"accept-language":"tr","x-title-mode":"original"}', true);
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire","en":{"title":"Harry Potter and the Goblet of Fire"}}'::jsonb), 'Harry Potter and the Goblet of Fire', 'original: kitap eser adıyla');
select is(loc_title('Sen ve Ben', '{"local_title":"Sen ve Ben"}'::jsonb), 'Sen ve Ben', 'original: orijinal ad yoksa kayıtlı ad');

select set_config('request.headers', '{"accept-language":"en","x-title-mode":"local"}', true);
select is(loc_title('The Godfather', '{"orig_title":"The Godfather","local_title":"Baba","en":{"title":"The Godfather","local_title":"The Godfather Part I"}}'::jsonb), 'The Godfather Part I', 'İngilizce local: en.local_title');

select set_config('request.headers', '{"accept-language":"en","x-title-mode":"bogus"}', true);
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire","en":{"title":"Harry Potter and the Goblet of Fire"}}'::jsonb), 'Harry Potter and the Goblet of Fire', 'bilinmeyen değer auto sayılır');

select * from finish();
rollback;
