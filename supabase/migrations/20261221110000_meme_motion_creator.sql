-- Hareketli anlık (fragman kesiti ya da kendi videon) yalnızca Üretici üyelikte. Uygulama sekmeleri kilitliyor; bu
-- kural, istemciyi atlayan doğrudan kayıtları da engeller. Üretici ücreti (creator_paywall) kapalı olsa da geçerli:
-- uygulamadaki gelişmiş editör kilidi gibi yalnızca üyeliğe bakar. Var olan paylaşımlara dokunulmaz (yalnızca ekleme).
create or replace function has_creator_membership(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships where user_id = p_user
                 and greatest(creator_until, creator_comp_until) > now());
$$;
revoke execute on function has_creator_membership(uuid) from public, anon, authenticated;

create or replace function memes_motion_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.clip_youtube_id is not null or new.video_url is not null)
     and auth.role() = 'authenticated'
     and not has_creator_membership(new.user_id) then
    raise exception 'Kesit ve kendi videondan anlık Üretici üyeliğinde.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function memes_motion_creator() from public, anon, authenticated;

-- Adı "memes_aa_…": aynı türden tetikleyiciler ada göre sırayla çalışır; üyelik kontrolü görsel / video
-- kontrollerinden (memes_audio_check, memes_before_insert) önce gelsin ki üye olmayan doğru nedeni görsün.
drop trigger if exists memes_aa_motion_creator on memes;
create trigger memes_aa_motion_creator before insert on memes
  for each row execute function memes_motion_creator();
