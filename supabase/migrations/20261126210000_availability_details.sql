-- "Nerede izlenir" için platform logosu ve sıralama bilgisi
alter table availability
  add column provider_logo_url text,
  add column display_priority int not null default 100;

create index on availability (media_id, country);
