-- Memenin yapıldığı sahne (kaynak kare): katmanlı memeler görsele basıldığı için her biri ayrı dosya; aynı sahneden
-- yapılanları gruplamak için kaynak ayrıca saklanır (TMDB karesi, YouTube kesiti "yt:<id>:<sn>" vb.).
alter table memes add column scene text check (char_length(scene) <= 500);
create index on memes (media_id, scene);
