-- Bildirim ayarları: video, suggestion ve repost listede yoktu; kapatınca kaydedilmiyor, bildirim gelmeye devam ediyordu.
create or replace function set_muted_push(p_kinds text[]) returns void
language sql security definer set search_path = public as $$
  update profiles set muted_push = coalesce((
    select array_agg(distinct k) from unnest(p_kinds) k
    where k in ('recommendation', 'message', 'group', 'voice', 'like', 'reply', 'comment', 'repost', 'follow',
                'creation', 'release', 'video', 'price', 'list', 'suggestion', 'promo')
  ), '{}')
  where id = auth.uid();
$$;
