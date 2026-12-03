-- Gelişmiş editör (Üretici): videolu memelerde (kesit / kendi videon) belli saniyelerde görünen yazı ve çıkartmalar.
-- Oynatıcı döngünün başından itibaren geçen süreye göre çizer; videoya gömülmez.
-- [{ "kind": "text" | "sticker", "text", "color"?, "boxed"?, "x", "y", "size", "start", "end" }]
alter table memes
  add column if not exists overlays jsonb
    check (overlays is null or (jsonb_typeof(overlays) = 'array' and jsonb_array_length(overlays) <= 12));
