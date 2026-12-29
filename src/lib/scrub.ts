/** Hata yazısından kişiye veya atölyeye ait olabilecek her şeyi çıkarır. */
export function scrub(text: string, max = 300): string {
  return text
    .replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|data:)\S+/gi, '<adres>')
    .replace(/[^\s@"'(<]+@[^\s@"')>]+/g, '<e-posta>')
    // Tırnak içi yazılmış bir değer olabilir; alt çizgili olan veritabanı adıdır, kalsın.
    .replace(/"([^"]*)"/g, (all, word: string) => (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(word) ? all : '"…"'))
    .replace(/[\w-]{32,}/g, '<kimlik>')
    .replace(/\d{6,}/g, '<sayı>')
    .slice(0, max);
}

/** Hatanın geçtiği işlevler. İlk satırı ve klasör adlarını almaz. */
export function shortStack(stack: unknown): string {
  if (typeof stack !== 'string') return '';
  return stack.split('\n').filter((line) => /^\s*at .*:\d+/.test(line)).slice(0, 8)
    .map((line) => line.trim().replace(/address at /, '').replace(/[^\s()]*\//g, ''))
    .join('\n').slice(0, 800);
}
