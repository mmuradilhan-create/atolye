// Tarayıcıda zamanlanmış bildirim yok.
export async function syncReminders(): Promise<boolean> { return true; }
export async function clearReminders(): Promise<void> {}
export function onReminderTap(): () => void { return () => undefined; }
