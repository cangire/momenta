-- Mevcut memelerin kaynak sahnesi: TMDB karesinden yapılanlar doğrudan o kare; katmanlı (görsele basılmış) olanlar
-- içeriğin sahne kareleriyle görüntü benzerliği (dHash) karşılaştırılarak eşleştirildi.
update memes set scene = image_url where scene is null and image_url like 'https://image.tmdb.org/%';
update memes set scene = 'https://image.tmdb.org/t/p/w780/fnIcdPVaO4JAzfLhv8OVEqFK6a7.jpg'
  where id in ('882ab472-45b2-4f40-9ccc-272a5b07f371', '786b280b-a7f6-4cb9-8106-9d2bdf27d158',
               'deb79aad-a955-4e26-a958-fa0351b16cb7') and scene is null;
update memes set scene = 'https://image.tmdb.org/t/p/w780/ggqvhSdAASrseKuMlzk51sbvbE8.jpg'
  where id = '268248b0-6869-48dd-b021-e78a8b36f3c7' and scene is null;
update memes set scene = 'yt:' || clip_youtube_id || ':' || round(clip_start)::int
  where scene is null and clip_youtube_id is not null;
