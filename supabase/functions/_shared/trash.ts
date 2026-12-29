import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Kaydı silinmiş kişilerin giriş hesaplarını ve fotoğraf dosyalarını siler (trash tablosu).
 * Önce hesaplar silinir. Süre yetmezse kalanı gece işi tamamlar.
 */
export async function emptyTrash(admin: SupabaseClient, seconds: number): Promise<void> {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const { data, error } = await admin.from("trash").select("kind, ref").order("kind").limit(500);
    if (error) throw error;
    const refs = (kind: string) => data.filter((r) => r.kind === kind).map((r) => r.ref as string);
    const done: string[] = [];
    for (const id of refs("login")) {
      const { error } = await admin.auth.admin.deleteUser(id);
      if (!error || error.status === 404) done.push(id);
      else console.error("giriş hesabı silinmedi", error.message);
    }
    const photos = refs("photo");
    if (photos.length > 0) {
      const { error } = await admin.storage.from("photos").remove(photos);
      if (error) console.error("fotoğraflar silinmedi", error.message);
      else done.push(...photos);
    }
    if (done.length === 0) return;
    const cleared = await admin.rpc("clear_trash", { p_refs: done });
    if (cleared.error) throw cleared.error;
  }
}
