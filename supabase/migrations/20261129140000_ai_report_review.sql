-- Şikâyetler önce yapay zekâ ile incelenir (moderate-report fonksiyonu): açık ihlalse içerik otomatik kaldırılır
-- (ya da spoiler şikâyetinde spoiler olarak işaretlenir) ve kayda geçer; uygun ya da emin değilse yönetici kuyruğunda
-- yapay zekânın notuyla bekler. Kullanıcı şikâyetlerinde otomatik işlem yok: yalnızca değerlendirme notu.

alter table reports
  add column ai_status text check (ai_status in ('pending', 'violation', 'ok', 'unsure', 'error')),
  add column ai_reason text check (char_length(ai_reason) <= 500),
  add column ai_checked_at timestamptz,
  add column auto_action text check (auto_action in ('removed', 'spoiler', 'none'));

-- Otomatik kaldırılanların kopyası (yönetici görür; yanlış kaldırma olursa içerik buradan okunabilir).
create table moderation_log (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references reports on delete set null,
  target_type text not null,
  target_id uuid not null,
  target_user uuid references profiles on delete set null,
  action text not null check (action in ('removed', 'spoiler')),
  reason text,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);
alter table moderation_log enable row level security;
create policy "yönetici kaydı görür" on moderation_log for select using (is_admin());
create index on moderation_log (created_at desc);

-- Şikâyet gelince incelemeyi başlat (gizli başlıkla; fonksiyon JWT'siz).
create or replace function on_report_review() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  new.ai_status := 'pending';
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/moderate-report',
    body := jsonb_build_object('reportId', new.id),
    headers := internal_headers(),
    timeout_milliseconds := 60000
  );
  return new;
end; $$;
-- BEFORE: ai_status satırla birlikte yazılır; istek işlem bitince (commit sonrası) gönderilir.
create trigger reports_ai_review before insert on reports for each row execute function on_report_review();

drop function admin_reports();
create function admin_reports()
returns table (
  id uuid, created_at timestamptz, reason text, target_type text, target_id uuid,
  reporter text, target_user text, target_username text, review_body text, review_media uuid, report_count int,
  meme_image text, meme_text text, ai_status text, ai_reason text
)
language sql stable security invoker set search_path = public as $$
  select r.id, r.created_at, r.reason, r.target_type, r.target_id,
         coalesce(rp.display_name, rp.username),
         coalesce(tu.display_name, tu.username, ru.display_name, ru.username, mu.display_name, mu.username,
                  cu.display_name, cu.username, ou.display_name, ou.username),
         coalesce(tu.username, ru.username, mu.username, cu.username, ou.username),
         coalesce(rv.body, co.body, cr.title || ' — ' || left(cr.description, 300)),
         coalesce(rv.media_id, mm.media_id),
         (select count(*)::int from reports x where x.target_id = r.target_id and x.resolved_at is null),
         coalesce(mm.image_url, cr.cover_url),
         nullif(concat_ws(' / ', mm.top_text, mm.bottom_text), ''),
         r.ai_status, r.ai_reason
  from reports r
  join profiles rp on rp.id = r.reporter_id
  left join profiles tu on r.target_type = 'user' and tu.id = r.target_id
  left join reviews rv on r.target_type = 'review' and rv.id = r.target_id
  left join profiles ru on ru.id = rv.user_id
  left join memes mm on r.target_type = 'meme' and mm.id = r.target_id
  left join profiles mu on mu.id = mm.user_id
  left join creations cr on r.target_type = 'creation' and cr.id = r.target_id
  left join profiles cu on cu.id = cr.user_id
  left join comments co on r.target_type = 'comment' and co.id = r.target_id
  left join profiles ou on ou.id = co.user_id
  where is_admin() and r.resolved_at is null
  order by case r.ai_status when 'unsure' then 0 when 'error' then 1 when 'pending' then 2 else 3 end, r.created_at desc
  limit 200;
$$;
grant execute on function admin_reports() to authenticated;

create or replace function admin_moderation_log()
returns table (
  id uuid, created_at timestamptz, target_type text, action text, reason text, snapshot jsonb, username text
)
language sql stable security invoker set search_path = public as $$
  select l.id, l.created_at, l.target_type, l.action, l.reason, l.snapshot, p.username
  from moderation_log l left join profiles p on p.id = l.target_user
  where is_admin()
  order by l.created_at desc
  limit 100;
$$;
grant execute on function admin_moderation_log() to authenticated;
