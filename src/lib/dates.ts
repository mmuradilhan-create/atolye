const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function dayDiff(a: Date, b: Date): number {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // Yaz saati geçişinde gün 23 veya 25 saat olabilir, o yüzden yuvarla.
  return Math.round((start(a) - start(b)) / DAY);
}

/** "bugün 18:00", "yarın 09:00", "Cuma 14:00", "12 Oca 14:00" */
export function when(d: Date, now = new Date()): string {
  const diff = dayDiff(d, now);
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  const day =
    diff === 0 ? 'bugün'
    : diff === 1 ? 'yarın'
    : diff === -1 ? 'dün'
    : diff > 1 && diff < 7 ? DAYS[d.getDay()]
    : `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
  return `${day} ${clock(d)}`;
}

function span(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / MINUTE))} dk`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)} saat`;
  return `${Math.floor(ms / DAY)} gün`;
}

export type Urgency = 'ok' | 'soon' | 'late';

export function remaining(due: Date, now = new Date()): { text: string; urgency: Urgency } {
  const ms = due.getTime() - now.getTime();
  if (ms <= 0) return { text: `${span(-ms)} gecikti`, urgency: 'late' };
  return { text: `${span(ms)} kaldı`, urgency: ms <= HOUR ? 'soon' : 'ok' };
}

export type Preset = { label: string; date: Date };

/** Dönüş için hazır seçenekler; geçmişte kalan veya çok yakın olanlar çıkarılır. */
export function duePresets(now = new Date()): Preset[] {
  const at = (days: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  const inHours = (h: number) => {
    const d = new Date(now.getTime() + h * HOUR);
    d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
    return d;
  };
  return [
    { label: '1 saat sonra', date: inHours(1) },
    { label: '3 saat sonra', date: inHours(3) },
    { label: 'Bugün mesai bitimi', date: at(0, 18) },
    { label: 'Yarın mesai bitimi', date: at(1, 18) },
    { label: '1 hafta sonra', date: at(7, 18) },
  ].filter((p) => p.date.getTime() - now.getTime() > 30 * MINUTE);
}
