/** Davet kodu bu kadar gün geçer (veritabanındaki handle_new_user ile aynı). */
export const INVITE_DAYS = 14;
/** Telefonu değişenin giriş kodu (veritabanındaki use_login_code ile aynı). */
export const LOGIN_CODE_DAYS = 1;

/**
 * Kodu karekodun adresinden, davet mesajının tamamından veya elle yazılandan ayıklar; yoksa null.
 * Tek satırlık kutu satır sonlarını silebildiği için kodun ardından hemen yazı gelebilir.
 */
export function readCode(text: string): string | null {
  const plain = text.replace(/[\s-]/g, '');
  const code = /[?&]kod=([A-Z0-9]{8})/i.exec(text)?.[1]
    ?? /kodu:?\s*([A-Z0-9]{4}\s?[A-Z0-9]{4})/i.exec(text)?.[1]
    ?? /^[A-Z0-9]{8}$/i.exec(plain)?.[0];
  return code?.replace(/\s/g, '').toUpperCase() ?? null;
}

/** Okunması kolay olsun diye ortasından ayrılır: "7KMR PX4T". */
export const spaced = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;

/**
 * Karekodun içindeki adres. Uygulama kurulu değilse telefonun kamerası bu adresten indirir,
 * kuruluysa uygulamadaki okuyucu aynı karekoddan kodu alır.
 */
export const codeLink = (installUrl: string | null, code: string) => {
  const url = installUrl ?? 'atolye://';
  return `${url}${url.includes('?') ? '&' : '?'}kod=${code}`;
};
