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

/** "bugün", "yarın", "Cuma", "12 Oca" */
export function dayName(d: Date, now = new Date()): string {
  const diff = dayDiff(d, now);
  const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
  return diff === 0 ? 'bugün'
    : diff === 1 ? 'yarın'
    : diff === -1 ? 'dün'
    : diff > 1 && diff < 7 ? DAYS[d.getDay()]
    : `${d.getDate()} ${MONTHS[d.getMonth()]}${year}`;
}

/** "bugün 18:00", "yarın 09:00", "Cuma 14:00", "12 Oca 14:00" */
export const when = (d: Date, now = new Date()) => `${dayName(d, now)} ${clock(d)}`;

/** Aradan geçen süre. Bir günden uzunsa takvim günü sayılır: cumadan pazartesiye 3 gündür. */
function span(from: Date, to: Date): string {
  const ms = to.getTime() - from.getTime();
  if (ms >= DAY) return `${Math.max(1, dayDiff(to, from))} gün`;
  const minutes = Math.max(1, Math.round(ms / MINUTE));
  return minutes < 60 ? `${minutes} dk` : `${Math.round(minutes / 60)} saat`;
}

export type Urgency = 'ok' | 'soon' | 'late';

export function remaining(due: Date, now = new Date()): { text: string; urgency: Urgency } {
  const ms = due.getTime() - now.getTime();
  if (ms <= 0) return { text: `${span(due, now)} gecikti`, urgency: 'late' };
  return { text: `${span(now, due)} kaldı`, urgency: ms <= HOUR ? 'soon' : 'ok' };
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
  const today = at(0, 18);
  const day = now.getDay();
  return [
    ...[
      { label: '1 saat sonra', date: inHours(1) },
      { label: '3 saat sonra', date: inHours(3) },
    ].filter((p) => p.date.getTime() !== today.getTime()), // Aynı zaman iki satırda durmasın.
    { label: 'Bugün mesai bitimi', date: today },
    { label: 'Yarın mesai bitimi', date: at(1, 18) },
    // Cuma ve cumartesi alınan alet çoğunlukla hafta sonunu dışarıda geçirir.
    ...(day >= 5 ? [{ label: 'Pazartesi mesai bitimi', date: at(8 - day, 18) }] : []),
    { label: '1 hafta sonra', date: at(7, 18) },
  ].filter((p) => p.date.getTime() - now.getTime() > 30 * MINUTE);
}
