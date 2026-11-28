// Metro ayarı: Expo varsayılanları + mağaza derlemelerinde console çıktılarını kaldır
// (iç bilgiler loglarda sızmasın, paket küçülsün). Geliştirmede loglar aynen kalır.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

config.transformer.minifierConfig = {
  ...config.transformer.minifierConfig,
  compress: {
    ...(config.transformer.minifierConfig?.compress ?? {}),
    drop_console: true,
  },
};

module.exports = config;
