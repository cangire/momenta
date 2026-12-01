-- Geri bildirim ajanı: yeni şikâyet / öneri / hata bildirimi gelince Claude önce değerlendirir (tür, öncelik, özet,
-- yapılacak iş, kullanıcıya yanıt taslağı); yöneticiye bildirim gider, yanıt yönetici onaylayınca gönderilir.
alter table feedback add column ai jsonb;
alter table feedback add column ai_status text not null default 'pending' check (ai_status in ('pending', 'done', 'error'));

create or replace function on_feedback_triage() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/feedback-triage',
    body := jsonb_build_object('id', new.id),
    headers := internal_headers()
  );
  return new;
end; $$;
drop trigger if exists feedback_triage on feedback;
create trigger feedback_triage after insert on feedback for each row execute function on_feedback_triage();

drop function if exists admin_feedback(text);
create function admin_feedback(p_status text default null)
returns table (id uuid, created_at timestamptz, kind text, body text, context jsonb, status text, reply text,
  replied_at timestamptz, username text, display_name text, ai jsonb, ai_status text)
language sql stable security definer set search_path = public as $$
  select f.id, f.created_at, f.kind, f.body, f.context, f.status, f.reply, f.replied_at, p.username, p.display_name,
         f.ai, f.ai_status
  from feedback f join profiles p on p.id = f.user_id
  where is_admin() and (p_status is null or f.status = p_status)
  order by case f.status when 'new' then 0 when 'seen' then 1 else 2 end, f.created_at desc
  limit 200;
$$;
revoke execute on function admin_feedback(text) from public, anon;
grant execute on function admin_feedback(text) to authenticated;
