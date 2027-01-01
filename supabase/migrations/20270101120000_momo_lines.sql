-- Kedi Momo'nun yapay zekâyla yazılmış cümleleri: aynı esere aynı şeyi yapan herkese saklanan cümlelerden biri
-- gösterilir, her seferinde yeniden yazdırılmaz. Kullanıcıya ait hiçbir bilgi yok. Yalnızca sunucu (`momo`) okur, yazar.
create table public.momo_lines (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references public.media_items on delete cascade,
  lang text not null check (lang in ('tr', 'en')),
  kind text not null check (kind in ('planned', 'in_progress', 'progress', 'completed')),
  line text not null check (char_length(line) between 4 and 110),
  created_at timestamptz not null default now(),
  unique (media_id, lang, kind, line)
);
alter table public.momo_lines enable row level security;
revoke all on public.momo_lines from anon, authenticated;
grant select, insert, delete on public.momo_lines to service_role;
comment on table public.momo_lines is
  'Momo''nun saklanan cümleleri. Yönerge (momo-line.ts) esaslı değişirse eski cümleler için tablo boşaltılabilir.';

-- Bildirilen cümle başkasına gösterilmesin diye silinir; metni geri bildirimde durur (reportAiOutput gövdesi:
-- "[AI · momo] neden", boş satır, cümle).
create function public.on_momo_line_reported() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from momo_lines where line = split_part(new.body, E'\n\n', 2);
  return null;
end $$;
revoke execute on function public.on_momo_line_reported() from public, anon, authenticated;

create trigger momo_line_reported after insert on public.feedback
  for each row when (new.context ->> 'ai' = 'momo') execute function public.on_momo_line_reported();
