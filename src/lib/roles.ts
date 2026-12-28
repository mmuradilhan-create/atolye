import type { Profile } from './types';

export function roleLabel(p: Pick<Profile, 'role' | 'isAdmin'>): string {
  if (p.isAdmin) return 'Sorumlu ve admin';
  return p.role === 'manager' ? 'Sorumlu' : 'Kullanıcı';
}
