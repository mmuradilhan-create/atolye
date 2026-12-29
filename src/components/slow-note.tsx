import { useEffect, useState } from 'react';

import { color } from '@/theme';
import { T } from './ui';

const SLOW_MS = 5_000;

/** Kayıt uzarsa ne beklendiğini söyler; zayıf çekimde fotoğrafın gitmesi bir dakikayı bulabilir. */
export function SlowNote() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!slow) return null;
  return (
    <T v="small" tint={color.quiet} style={{ textAlign: 'center' }}>
      Fotoğraf gönderiliyor. İnternet yavaşsa biraz sürebilir.
    </T>
  );
}
