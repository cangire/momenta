-- Mesaja yanıt (kişi ve grup sohbeti).
-- Yanıtta alıntının kopyası değil bağı durur: mesaj silinince ya da şikâyet edilince alıntıda da içeriği kalmaz.
-- Bağ yalnızca aynı sohbetteki bir mesaja olabilir (bileşik yabancı anahtar); mesajın satırı giderse bağ boşalır.

create unique index recommendation_messages_reply_key on recommendation_messages (id, recommendation_id);
create unique index chat_group_messages_reply_key on chat_group_messages (id, group_id);

alter table recommendation_messages
  add column reply_to uuid,
  -- "Yanıtla" öneri kartında seçildi: konu değişmese de alıntı çıksın.
  add column replies_rec boolean not null default false,
  add constraint recommendation_messages_reply_fkey foreign key (reply_to, recommendation_id)
    references recommendation_messages (id, recommendation_id) on delete set null (reply_to);
create index on recommendation_messages (reply_to) where reply_to is not null;

alter table chat_group_messages
  add column reply_to uuid,
  add constraint chat_group_messages_reply_fkey foreign key (reply_to, group_id)
    references chat_group_messages (id, group_id) on delete set null (reply_to);
create index on chat_group_messages (reply_to) where reply_to is not null;
