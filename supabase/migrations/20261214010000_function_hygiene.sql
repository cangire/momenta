-- Veritabanı temizliği (Supabase güvenlik denetçisi uyarıları):
-- 1) public şemasında search_path'i sabit olmayan fonksiyonlara `public, extensions` sabitlenir (yol değiştirme
--    saldırısına karşı). Gövde değişmez.
-- 2) Tetikleyici fonksiyonlarının (trigger / event_trigger) çalıştırma izni anon, authenticated ve public'ten alınır.
--    Tetikleyiciler bu izne bakmadan çalışır (izin yalnızca CREATE TRIGGER anında aranır); doğrudan çağrı zaten
--    anlamsızdı, liste temizlenir.

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, extensions', f.sig);
  end loop;

  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
