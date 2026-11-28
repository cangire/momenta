-- Sahne dublajı: içeriğin YouTube fragmanından / kesitinden seçilen bölüm (en fazla 20 sn) sessiz ve döngüde oynar,
-- üreticinin seslendirmesi (audio_url) üstünde çalar. Video indirilmez; YouTube oynatıcısıyla gömülü oynatılır.
alter table memes
  add column clip_youtube_id text check (clip_youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  add column clip_start real check (clip_start >= 0),
  add column clip_end real,
  add constraint memes_clip_check check (
    clip_youtube_id is null
    or (clip_start is not null and clip_end is not null and clip_end > clip_start and clip_end - clip_start <= 20.5)
  );
