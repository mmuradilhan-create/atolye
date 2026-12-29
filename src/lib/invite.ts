/** Davet kodu bu kadar gün geçer (veritabanındaki handle_new_user ile aynı). */
export const INVITE_DAYS = 14;

/**
 * Kod kutusuna çoğu kişi gelen mesajın tamamını yapıştırır; kodu ve e-postayı içinden ayıklar.
 * Tek satırlık kutu satır sonlarını silebildiği için kodun ardından hemen yazı gelebilir.
 */
export function readInvite(text: string): { code: string; email: string | null } {
  const code = /davet kodu:?\s*([A-Z0-9]{8})/i.exec(text)?.[1];
  if (!code) return { code: text.trim(), email: null };
  const email = /e-posta:?\s*(\S+@\S+?)(?=\s|davet kodu|$)/i.exec(text)?.[1] ?? null;
  return { code: code.toUpperCase(), email };
}
