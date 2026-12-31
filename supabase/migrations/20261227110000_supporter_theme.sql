-- Destekçinin profil teması: "auto" mevsime göre değişir. Yalnızca destekçilikte gösterilir (is_supporter); üyelik
-- bitince tercih silinmez, görünmez.
alter table profiles add column if not exists supporter_theme text not null default 'auto'
  check (supporter_theme in ('auto', 'winter', 'spring', 'summer', 'autumn', 'off'));
grant select (supporter_theme) on profiles to authenticated;
