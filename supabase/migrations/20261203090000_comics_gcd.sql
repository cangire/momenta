-- Çizgi roman kaynağı Comic Vine'dan (yalnızca ticari olmayan kullanım) Apple Books + Grand Comics Database'e geçti.
-- Comic Vine arama önbelleği ve kimlik eşlemeleri silinir. Mevcut çizgi roman kayıtları açıldıklarında (ya da toplu
-- tazelemeyle) Apple Books / GCD verisine çevrilir; Comic Vine alanları (comicvine_id, deck, site_url) o sırada silinir.
delete from home_cache where key like 'cv_search:%';
delete from external_ids where source = 'comicvine';
