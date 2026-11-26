-- Sahiplik, durumdan ayrı bir bilgi: oyunu/kitabı almış ama henüz başlamamış olabilirsin.
alter table user_library
  add column owned boolean not null default false,
  add column owned_platform text; -- steam | epic | ps | xbox | switch | physical | ...

-- Steam'den gelen her oyun zaten sahip olunan bir oyundur.
update user_library set owned = true, owned_platform = 'steam' where source = 'steam';
