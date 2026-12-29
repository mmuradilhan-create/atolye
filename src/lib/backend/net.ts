type Fetch = typeof fetch;

/** Sunucunun kendisi değil, önündeki kapı cevap verdi: kapalı, dolu, durdurulmuş ya da kotası bitmiş. */
export function isDown(url: string, status: number): boolean {
  // Fonksiyonlarımız kendi hatasını da 502 ile bildirir.
  if (status === 502) return !url.includes('/functions/v1/');
  return [402, 503, 504, 540, 544].includes(status) || (status >= 520 && status <= 530);
}

/** Bir isteğin en uzun süresi. Android'de kopuk bağlantıdaki istek kendiliğinden bitmez. */
export function limitFor(url: string): number {
  if (url.includes('-tam.jpg')) return 300_000; // arkada gider, kimse beklemez
  if (/\/storage\/v1\/object\/photos\/|\/functions\/v1\/(recognize|check-return|count)/.test(url)) return 60_000;
  if (url.includes('/functions/v1/delete-account')) return 90_000; // büyük atölyede bir dakikayı bulur
  // Oturum yenileme yarım dakika boyunca kendisi yeniden dener; kısa olsun ki toplamı uzamasın.
  return url.includes('/auth/v1/') ? 15_000 : 20_000;
}

/** Giriş yapmadan da sorulabilenler. */
const OPEN = /\/auth\/v1\/|\/functions\/v1\/enter|\/rpc\/(workshop_signup_open|app_requirements|report_error)$/;

/**
 * Sunucuya giden her isteğin geçtiği yer. Ulaşılamayan sunucunun bütün halleri tek bir ağ hatasına
 * döner; böylece ekranlar "bağlantını kontrol et" der, oturum ve bekleyen fotoğraflar silinmez.
 * onStale: girişli bir istek oturumsuz çıktı, yani süresi dolan oturum yenilenemedi.
 */
export function guardFetch(key: string, onStale: () => void, send: Fetch = fetch): Fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!OPEN.test(url.split('?')[0])) {
      const token = new Headers(init?.headers).get('Authorization');
      if (!token || token === `Bearer ${key}`) {
        onStale();
        throw new TypeError('Network request failed (session)');
      }
    }

    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), limitFor(url));
    try {
      const response = await send(input, { ...init, signal: stop.signal });
      if (isDown(url, response.status)) throw new TypeError(`Network request failed (${response.status})`);
      return response;
    } catch (e) {
      if (!stop.signal.aborted) throw e;
      // Adı AbortError olmazsa supabase-js süresi dolan isteği üç kez daha dener.
      throw Object.assign(new Error('Request timed out'), { name: 'AbortError', cause: e });
    } finally {
      clearTimeout(timer);
    }
  };
}
