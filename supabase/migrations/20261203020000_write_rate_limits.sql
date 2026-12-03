-- Spam koruması: uygulamanın doğrudan veritabanına yazdığı sosyal işlemlere kullanıcı başına hız sınırı.
-- (Sunucu fonksiyonları zaten hit_rate_limit kullanıyor; yorum, mesaj, takip gibi doğrudan yazmalarda yoktu.)
-- Sınırlar normal kullanımın çok üstünde; yalnızca otomatik / bot yazmalarını keser. Yöneticiler ve sunucu
-- (auth.uid() boş) muaf. Kütüphane / toplu içe aktarma (user_library) bilerek sınırsız.
create or replace function write_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or is_admin() then
    return new;
  end if;
  if not hit_rate_limit(v_uid, 'w:' || tg_table_name, tg_argv[0]::int, tg_argv[1]::int) then
    raise exception 'rate_limited' using errcode = 'P0001', hint = tg_table_name;
  end if;
  return new;
end;
$$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- tablo, sınır, pencere (saniye)
      ('reviews', 30, 600),
      ('review_replies', 40, 600),
      ('review_likes', 300, 600),
      ('comments', 40, 600),
      ('memes', 20, 3600),
      ('meme_likes', 300, 600),
      ('follows', 200, 3600),
      ('chat_group_messages', 60, 60),
      ('recommendation_messages', 60, 60),
      ('recommendations', 60, 3600),
      ('lists', 30, 3600),
      ('list_items', 300, 600),
      ('creations', 10, 3600),
      ('reports', 20, 3600),
      ('feedback', 10, 3600)
    ) as t(tbl, lim, win)
  loop
    execute format('drop trigger if exists write_rate_limit on %I', r.tbl);
    execute format(
      'create trigger write_rate_limit before insert on %I for each row execute function write_rate_limit(%L, %L)',
      r.tbl, r.lim, r.win);
  end loop;
end;
$$;
