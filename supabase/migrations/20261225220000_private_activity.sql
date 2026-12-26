-- Gizli hesabın izleri: beğenileri, yeniden gönderileri ve cevapları API'den herkes okuyabiliyordu. Artık yalnızca
-- kendisi ve takipçileri görür. Beğeni sayıları eksilmez: sayan fonksiyonlar kimin beğendiğini açmadan sayar.

create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

-- Şemaya kapalı (API'den çağrılamaz); aşağıdaki sorgu fonksiyonları kullanır.
create or replace function private.like_total(p_kind text, p_id uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'creation' then (select count(*) from creation_likes k where k.creation_id = p_id)
    when 'meme' then (select count(*) from meme_likes k where k.meme_id = p_id)
    when 'review' then (select count(*) from review_likes k where k.review_id = p_id)
  end;
$$;
revoke all on function private.like_total(text, uuid) from public;
grant execute on function private.like_total(text, uuid) to anon, authenticated, service_role;

-- Canlıdaki tanım değiştirilir (yeniden yazmak sonraki bir sürümü geri alabilirdi). Aranan metin yoksa durur.
do $$
declare
  r record;
  v_def text;
begin
  for r in
    select * from (values
      ('creation_summaries', '(select count(*)::int from creation_likes k where k.creation_id = c.id)',
        'private.like_total(''creation'', c.id)::int'),
      ('meme_summaries', '(select count(*)::int from meme_likes k where k.meme_id = x.id)',
        'private.like_total(''meme'', x.id)::int'),
      ('review_stats', '(select count(*) from review_likes l where l.review_id = r.id)',
        'private.like_total(''review'', r.id)')
    ) v(fn, old, new)
  loop
    select pg_get_functiondef(p.oid) into strict v_def
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.fn;
    if position(r.old in v_def) = 0 then
      raise exception '% beklenen biçimde değil', r.fn;
    end if;
    execute replace(v_def, r.old, r.new);
  end loop;
end $$;

alter policy "eser beğenileri görünür" on creation_likes
  using (not is_blocked_between(auth.uid(), user_id) and not private_hidden(user_id));
alter policy "beğeniler görünür" on meme_likes
  using (not is_blocked_between(auth.uid(), user_id) and not private_hidden(user_id));
alter policy "beğeniler okunabilir" on review_likes
  using (not is_blocked_between(auth.uid(), user_id) and not private_hidden(user_id));
alter policy "yeniden gönderiler görünür" on reposts
  using (not is_blocked_between(auth.uid(), user_id) and not private_hidden(user_id));
-- Cevap, yorumun kendisi görünüyorsa görünür (reviews kuralları bu alt sorguda da geçerlidir).
alter policy "cevaplar okunabilir" on review_replies
  using (not is_blocked_between(auth.uid(), user_id) and not private_hidden(user_id)
    and exists (select 1 from reviews r where r.id = review_id));
