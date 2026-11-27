-- İlk taramada yıl / çeyrek sonu tarihleri (IGDB'nin "tarih belli değil" işareti) kesin çıkış gibi kaydedildi.
update media_events
set label = 'Tahmini: ' || extract(year from event_date)::int, notified = true
where kind = 'release' and label = 'Çıkış'
  and to_char(event_date, 'MM-DD') in ('12-31', '03-31', '06-30', '09-30');
