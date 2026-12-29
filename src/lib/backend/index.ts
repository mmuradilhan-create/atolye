import { DemoBackend } from './demo';
import { SupabaseBackend } from './supabase';
import type { Backend } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** Sunucu adresi verilmemişse (geliştirirken) hep örnek atölye açılır. */
const server: Backend = url && key ? new SupabaseBackend(url, key) : new DemoBackend();

/** Ekranların kullandığı veri kapısı. Örnek atölye gezilirken değişir, bu yüzden saklama: hep buradan oku. */
export let backend: Backend = server;

/** Örnek atölyeyi açar veya kapatır. Her açılışta baştan başlar, sunucuya hiçbir şey gitmez. */
export function openSample(open: boolean) {
  backend = open ? new DemoBackend() : server;
}
