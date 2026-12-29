const pad = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function DateTime({ value, onChange }: { value: Date; onChange: (date: Date) => void }) {
  return (
    <input
      type="datetime-local" aria-label="Tarih ve saat" value={local(value)} min={local(new Date())}
      onChange={(e) => { if (e.target.value) onChange(new Date(e.target.value)); }}
      style={{
        fontSize: 16, padding: 12, borderRadius: 14, border: '1px solid #AFBAB2',
        minHeight: 50, boxSizing: 'border-box', width: '100%', fontFamily: 'inherit',
      }}
    />
  );
}
