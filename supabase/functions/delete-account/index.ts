// POST {}           → kişi kendi hesabını siler.
// POST { workshop } → atölye sahibi atölyeyi, kendi hesabını ve ekibin hesaplarını siler.
//                     workshop: onaylamak için yazdığı atölye adı.
import { cors, json } from "../_shared/http.ts";
import { serverClient } from "../_shared/server.ts";
import { emptyTrash } from "../_shared/trash.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  // getCaller kullanılmaz: atölye sahibinin kapattığı hesabın kişisi de hesabını silebilmeli.
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const admin = serverClient();
  const { data, error: refused } = token
    ? await admin.auth.getUser(token)
    : { data: { user: null }, error: null };
  // Önceki denemenin cevabı telefona ulaşmamışsa hesap zaten yoktur. Yalnızca oturumu kapanan kişininki durur.
  if (refused?.code === "user_not_found") return json({ ok: true });
  if (!data.user) return json({ error: "not_member" }, 401);

  const body = await req.json().catch(() => null);
  const { error } = typeof body?.workshop === "string"
    ? await admin.rpc("delete_workshop", { p_user: data.user.id, p_name: body.workshop })
    : await admin.rpc("delete_person", { p_user: data.user.id });
  if (error) {
    if (error.code === "P0001") return json({ error: error.message }, 400);
    console.error("silinmedi", error.message);
    return json({ error: "unknown" }, 500);
  }
  // Kayıtlar silindi. Dosyalarda sorun çıkarsa gece işi yeniden dener, kişi beklemez.
  await emptyTrash(admin, 15).catch((e) => console.error("dosyalar kaldı", e));
  return json({ ok: true });
});
