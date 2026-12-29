// POST → silinmesi kararlaştırılmış dosyaları ve giriş hesaplarını siler.
// Her gece veritabanı çağırır (finish_deletions). Yetki sormaz: ne silineceğini çağıran seçemez.
import { cors, json } from "../_shared/http.ts";
import { serverClient } from "../_shared/server.ts";
import { emptyTrash } from "../_shared/trash.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  await emptyTrash(serverClient(), 100);
  return json({ ok: true });
});
