// Metro ayarı: Expo varsayılanları + mağaza derlemelerinde console çıktılarını kaldır
// (iç bilgiler loglarda sızmasın, paket küçülsün). Geliştirmede loglar aynen kalır.
// Sentry: kaynak haritalarına hata eşlemesi için Debug ID ekler (yayındaki hatalar okunur satırlarla görünür).
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const config = getSentryExpoConfig(__dirname);

config.transformer.minifierConfig = {
  ...config.transformer.minifierConfig,
  compress: {
    ...(config.transformer.minifierConfig?.compress ?? {}),
    drop_console: true,
  },
};

module.exports = config;
