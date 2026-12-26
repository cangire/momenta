-- İndirim bildirimi bir indirim için bir kez gider. Eskiden bir önceki günün fiyatına bakılıyordu: TL karşılığı kurla
-- birkaç kuruş oynadıkça süren indirim yeniden "düştü" sayılıyordu. Son bildirilen oran ve zamanı burada durur.
alter table game_prices
  add column if not exists sale_cut int,
  add column if not exists sale_notified_at timestamptz;

-- Daha önce bildirilenler: ilk çalışmada yeniden gitmesin.
update game_prices g
set sale_cut = greatest(n.cut, g.discount_percent), sale_notified_at = n.at
from (
  select url, max(created_at) as at, max((regexp_match(body, '%(\d{1,3}) indirimde|(\d{1,3})% off'))[1]::int) as cut
  from notifications
  where kind = 'release' and (body ~ '%\d{1,3} indirimde' or body ~ '\d{1,3}% off')
  group by url
) n
where n.url = '/media/' || g.media_id;
