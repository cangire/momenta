-- İlgilenmediğim türler: kullanıcı manga, müzik, podcast… gibi türleri kapatabilir. Arama, keşif, ana sayfa
-- rafları ve öneriler bu türleri göstermez; kütüphanedeki kayıtlar silinmez.
alter table profiles add column hidden_types text[] not null default '{}';
