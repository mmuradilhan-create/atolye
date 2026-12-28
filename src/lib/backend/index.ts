import { DemoBackend } from './demo';
import { SupabaseBackend } from './supabase';
import type { Backend } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** Sunucu adresi verilmemişse deneme sürümü açılır; ekranda her zaman uyarısı görünür. */
export const backend: Backend = url && key ? new SupabaseBackend(url, key) : new DemoBackend();
