-- Fiyat takibi artık IsThereAnyDeal ile mağazalar arası: en ucuz mağaza ve bağlantısı saklanır; Steam kimliği
-- olmayan oyunlar da (Epic, GOG…) takip edilebilir.
alter table game_prices
  alter column steam_appid drop not null,
  add column shop text,
  add column url text;
