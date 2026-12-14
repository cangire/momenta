-- loc_title: İngilizce arayüzde kitabın İngilizce katmanı, yoksa eser adı (metadata.work_title), yoksa kayıtlı ad
-- (20261217000000_book_work_title).
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select set_config('request.headers', '{"accept-language":"tr"}', true);
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire"}'),
          'Harry Potter ve Ateş Kadehi', 'Türkçe arayüzde kayıtlı ad');

select set_config('request.headers', '{"accept-language":"en-US"}', true);
select is(loc_title('Harry Potter ve Ateş Kadehi', '{"work_title":"Harry Potter and the Goblet of Fire"}'),
          'Harry Potter and the Goblet of Fire', 'İngilizcede eser adı');
select is(loc_title('Yüzüklerin Efendisi', '{"work_title":"The Lord of the Rings","en":{"title":"The Fellowship"}}'),
          'The Fellowship', 'İngilizce katman eser adından önce');
select is(loc_title('Dune', '{}'), 'Dune', 'ikisi de yoksa kayıtlı ad');
select is(loc_title('Dune', '{"work_title":""}'), 'Dune', 'boş eser adı sayılmaz');

select * from finish();
rollback;
