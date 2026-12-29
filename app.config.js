// Sabit ayarlar app.json'da. Burada APK bağlantısı ile mağaza sürümünün farkı (eas.json, EXPO_PUBLIC_APK) ve bir denetim var.
const EXACT_ALARM = 'android.permission.USE_EXACT_ALARM';

module.exports = ({ config }) => {
  // Sunucu adresi olmadan derlenen uygulama hata vermez, herkese örnek atölyeyi açar. Mağazaya öyle gitmesin.
  const { EAS_BUILD, EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_KEY: key } = process.env;
  if (EAS_BUILD === 'true' && !(url && key)) {
    throw new Error('Bu EAS ortamında EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_KEY yok.');
  }

  const { android } = config;
  // Google Play bu izni yalnızca çalar saat ve takvim uygulamalarına veriyor, mağaza sürümünde hiç bulunmamalı.
  // blockedPermissions, izni bir kütüphane eklerse de kaldırır.
  const list = process.env.EXPO_PUBLIC_APK === '1' ? 'permissions' : 'blockedPermissions';
  return { ...config, android: { ...android, [list]: [...android[list], EXACT_ALARM] } };
};
