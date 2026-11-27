-- Sohbet mesajı bildirimleri sohbet başına tek satır: okunmamış bir mesaj bildirimi varsa yenisi
-- eklenmez, o satır güncellenir (son mesaj, kaç mesaj, zaman). Gönderildi işareti sıfırlanır ki
-- push açıldığında son mesaj yine bildirilsin.

alter table notifications add column if not exists count integer not null default 1;

create or replace function on_message_notify() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  r recommendations;
  target uuid;
  link text;
  existing uuid;
  n integer;
begin
  select * into r from recommendations where id = new.recommendation_id;
  target := case when new.sender_id = r.from_user then r.to_user else r.from_user end;
  link := '/recommendation/' || r.id;

  if target is null or target = new.sender_id or is_blocked_between(target, new.sender_id) then
    return new;
  end if;

  select id, count into existing, n from notifications
  where user_id = target and kind = 'message' and url = link and read_at is null
  order by created_at desc limit 1;

  if existing is null then
    perform notify(target, new.sender_id, 'message', display_name_of(new.sender_id), new.body, link);
  else
    update notifications set
      count = n + 1,
      actor_id = new.sender_id,
      title = display_name_of(new.sender_id) || ' · ' || (n + 1) || ' yeni mesaj',
      body = left(new.body, 180),
      created_at = now(),
      sent_at = null
    where id = existing;
    perform net.http_post(
      url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/send-push',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  end if;
  return new;
end; $$;
