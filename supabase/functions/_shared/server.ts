import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./http.ts";

/** Yeni projelerde gizli anahtar SUPABASE_SECRET_KEYS içinde JSON olarak gelir. */
export function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    const key = JSON.parse(keys).default;
    if (key) return key;
  }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

/** RLS'yi aşan sunucu istemcisi. */
export const serverClient = (): SupabaseClient =>
  createClient(env("SUPABASE_URL"), serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
