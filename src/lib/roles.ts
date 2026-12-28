import type { Profile } from './types';

export function roleLabel(p: Pick<Profile, 'role' | 'isAdmin'>): string {
  if (p.isAdmin) return 'Atölye sahibi';
  return p.role === 'manager' ? 'Sorumlu' : 'Kullanıcı';
}
