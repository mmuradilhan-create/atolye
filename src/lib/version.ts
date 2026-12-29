import Constants from 'expo-constants';

/** app.json'daki sürüm. Android ve iPhone'da aynıdır, uygulamanın kendisiyle birlikte gelir. */
export const appVersion = Constants.expoConfig?.version ?? '0';

/** Parça parça sayı olarak karşılaştırır: 1.10, 1.9'dan yenidir. */
export function isOlder(version: string, than: string): boolean {
  const a = version.split('.').map(Number);
  const b = than.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff) return diff < 0;
  }
  return false;
}
