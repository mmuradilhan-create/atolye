// Sabit ayarlar app.json'da. Burada yalnızca APK bağlantısı ile mağaza sürümünün farkı var (eas.json, EXPO_PUBLIC_APK).
const EXACT_ALARM = 'android.permission.USE_EXACT_ALARM';

module.exports = ({ config }) => {
  const { android } = config;
  // Google Play bu izni yalnızca çalar saat ve takvim uygulamalarına veriyor, mağaza sürümünde hiç bulunmamalı.
  // blockedPermissions, izni bir kütüphane eklerse de kaldırır.
  const list = process.env.EXPO_PUBLIC_APK === '1' ? 'permissions' : 'blockedPermissions';
  return { ...config, android: { ...android, [list]: [...android[list], EXACT_ALARM] } };
};
