-- Tekrar rozetleri ("Friends · 5. kez"): kişinin aynı içeriği kaç ayrı günde bitirdiği. Aynı gün bir kez sayılır
-- (düğmeye art arda basmak rozet açmaz); tarihi bilinmeyenlerin hepsi bir kez. Gizli hesapta RLS yüzünden boş döner.
create or replace function repeats_of(p_user uuid)
returns table (media_id uuid, type media_type, title text, names text[], year int, times int)
language sql stable security invoker set search_path = public as $$
  select l.media_id, m.type, title_l(m), array_remove(array[m.title, m.original_title], null), m.year, c.n
  from user_library l
  join media_items m on m.id = l.media_id
  cross join lateral (
    select (count(distinct d) + (case when bool_or(d is null) then 1 else 0 end))::int as n
    from unnest(l.past_finishes || case when l.status = 'completed' then array[l.finished_on] else '{}'::date[] end) d
  ) c
  where l.user_id = p_user and cardinality(l.past_finishes) > 0 and c.n >= 2
  order by c.n desc, 3
  limit 200;
$$;
revoke execute on function repeats_of(uuid) from public, anon;
grant execute on function repeats_of(uuid) to authenticated;

-- Bitirilmiş diziyi baştan izlemeye başlamak ("Tekrar izlemek mi istiyorsun?" → Evet). Eskiden durum "izliyorum"a
-- dönerken ilk bitirme tarihi siliniyordu; artık geçmişe geçer. Yeni sezona ilerlemek tekrar değildir, buradan geçmez.
create or replace function start_again(p_media uuid, p_season int, p_episode int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update user_library
  set past_finishes = array_append(past_finishes, finished_on),
      status = 'in_progress',
      progress_season = p_season,
      progress_episode = p_episode,
      updated_at = now()
  where user_id = auth.uid() and media_id = p_media and status = 'completed';
  if not found then raise exception 'Bitirilmiş kayıt yok'; end if;
end; $$;
revoke execute on function start_again(uuid, int, int) from public, anon;
grant execute on function start_again(uuid, int, int) to authenticated;

-- Yanlış dokunuş: eski bitirme tarihi ve yeri geri gelir.
create or replace function undo_start_again(p_media uuid, p_season int, p_episode int) returns void
language plpgsql security invoker set search_path = public as $$
begin
  -- Tarihi bilinmeyen kayıt "bugün bitirildi" olmasın (set_finished_on tetikleyicisi).
  perform set_config('momenta.finish_unknown', '1', true);
  update user_library
  set finished_on = past_finishes[cardinality(past_finishes)],
      past_finishes = past_finishes[1:cardinality(past_finishes) - 1],
      status = 'completed',
      progress_season = p_season,
      progress_episode = p_episode
  where user_id = auth.uid() and media_id = p_media and status = 'in_progress' and cardinality(past_finishes) > 0;
  perform set_config('momenta.finish_unknown', '', true);
end; $$;
revoke execute on function undo_start_again(uuid, int, int) from public, anon;
grant execute on function undo_start_again(uuid, int, int) to authenticated;
