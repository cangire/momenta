/**
 * Bütün fonksiyonların CORS başlıkları — tek liste. İstemcinin gönderdiği her özel başlık (X-Region, X-Title-Mode)
 * burada olmalı; yoksa web'de tarayıcı isteği engeller (iOS / Android'de CORS denetimi yok).
 */
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-region, x-title-mode",
};
