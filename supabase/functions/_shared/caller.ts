import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./http.ts";

/** Yeni projelerde gizli anahtar SUPABASE_SECRET_KEYS içinde JSON olarak gelir. */
function serverKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    const key = JSON.parse(keys).default;
    if (key) return key;
  }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

export type Caller = {
  id: string;
  /** `admin` RLS'yi aşar: onunla yapılan her sorgu buna göre süzülmeli. */
  workshopId: string;
  role: "member" | "manager";
  isAdmin: boolean;
  /** RLS'yi aşan sunucu istemcisi. Yalnızca çağıran doğrulandıktan sonra verilir. */
  admin: SupabaseClient;
};

/** Oturumu doğrular. Oturum yoksa veya kişi pasifse null döner. */
export async function getCaller(req: Request): Promise<Caller | null> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const admin = createClient(env("SUPABASE_URL"), serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: profile } = await admin
    .from("profiles").select("role, active, is_admin, workshop_id").eq("id", data.user.id).maybeSingle();
  if (!profile?.active) return null;
  return {
    id: data.user.id,
    workshopId: profile.workshop_id,
    role: profile.role,
    isAdmin: profile.is_admin,
    admin,
  };
}
