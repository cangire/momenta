-- Kütüphane ekranı her açılışta bütün kütüphaneyi okuyordu. Artık son okumadan beri değişenler sorulur: her kaydın son
-- değişme anı ayrı tabloda durur (user_library herkese açık okunabildiği için orada tutulmaz: updated_at bilerek
-- değişmeyen bölüm işaretlemeleri de belli olurdu). Silinen kaydın satırı da silinir; istemci onu toplam sayıdan anlar.
create table library_changes (
  user_id uuid not null,
  media_id uuid not null,
  changed_at timestamptz not null default now(),
  primary key (user_id, media_id),
  foreign key (user_id, media_id) references user_library (user_id, media_id) on delete cascade on update cascade
);
create index library_changes_user_at_idx on library_changes (user_id, changed_at desc);
alter table library_changes enable row level security;
revoke all on library_changes from anon, authenticated;

create function note_library_changes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into library_changes (user_id, media_id) select user_id, media_id from changed_rows
  on conflict (user_id, media_id) do update set changed_at = excluded.changed_at;
  return null;
end; $$;
revoke execute on function note_library_changes() from public, anon, authenticated;
create trigger user_library_note_insert after insert on user_library
  referencing new table as changed_rows for each statement execute function note_library_changes();
create trigger user_library_note_update after update on user_library
  referencing new table as changed_rows for each statement execute function note_library_changes();

-- Kendi kütüphanem: toplam kayıt ve `p_since`ten beri değişenler. İki dakikalık pay: o sırada süren bir yazma kaçmasın.
create function library_sync(p_since timestamptz default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'now', now(),
    'total', (select count(*) from user_library where user_id = auth.uid()),
    'changed', coalesce((select jsonb_agg(c.media_id) from library_changes c
                         where c.user_id = auth.uid() and c.changed_at > p_since - interval '2 minutes'), '[]'::jsonb));
$$;
revoke execute on function library_sync(timestamptz) from public, anon;
grant execute on function library_sync(timestamptz) to authenticated;
