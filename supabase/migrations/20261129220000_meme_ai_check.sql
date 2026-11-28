-- Her yeni meme şikâyet beklemeden yapay zekâ denetiminden geçer (moderate-meme): açık ihlal ya da bağlı olduğu
-- içerikle açıkça ilgisizse kaldırılır ve sahibine nedeniyle bildirim gider; emin olunamayanlara dokunulmaz.
create or replace function on_meme_ai_check() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform net.http_post(
    url := 'https://rehpwcshcvsrjwgoqccy.supabase.co/functions/v1/moderate-meme',
    body := jsonb_build_object('memeId', new.id),
    headers := internal_headers(),
    timeout_milliseconds := 60000
  );
  return new;
end; $$;
create trigger memes_ai_check after insert on memes for each row execute function on_meme_ai_check();
