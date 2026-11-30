-- Bildirim ayarları: kişi istemediği türlerin push'unu kapatır (uygulamadaki bildirim listesinde yine görünür).
-- send-push susturulan türleri göndermez; voice fonksiyonu "voice" susturulduysa telefonu çaldırmaz.
alter table profiles add column muted_push text[] not null default '{}' check (cardinality(muted_push) <= 30);

create or replace function set_muted_push(p_kinds text[]) returns void
language sql security definer set search_path = public as $$
  update profiles set muted_push = coalesce((
    select array_agg(distinct k) from unnest(p_kinds) k
    where k in ('recommendation', 'message', 'group', 'voice', 'like', 'reply', 'comment', 'follow', 'creation',
                'release', 'price', 'list', 'promo')
  ), '{}')
  where id = auth.uid();
$$;
revoke execute on function set_muted_push(text[]) from public, anon;
grant execute on function set_muted_push(text[]) to authenticated;
