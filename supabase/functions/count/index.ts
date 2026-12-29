// POST { base64, width, height } → { recognitionId, seen }
//
// Sayım fotoğrafındaki aletleri bulur ve tanıma kaydına yazar; sayıma save_count_photo ekler.
// Claude'a yalnızca fotoğraf ve alet adları gider. Aletin kimde olduğu veya kayıp olduğu
// gitmez: cevabı yönlendirmesin.
import { getCaller } from "../_shared/caller.ts";
import { ask } from "../_shared/claude.ts";
import { cors, json } from "../_shared/http.ts";
import { BadPhoto, checkPhoto } from "../_shared/photo.ts";
import { buildRequest, type CatalogType, readAnswer } from "./core.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const caller = await getCaller(req);
  if (!caller) return json({ error: "not_member" }, 401);
  if (caller.role !== "manager") return json({ error: "not_manager" }, 403);

  let photo;
  try {
    photo = checkPhoto(await req.json());
  } catch (e) {
    if (e instanceof BadPhoto || e instanceof SyntaxError) {
      return json({ error: "photo_invalid" }, 400);
    }
    throw e;
  }

  // Dışarıdaki ve kayıp aletler de listede: panoda görünüyorlarsa kayıt yanlıştır.
  const types = await caller.admin.from("tool_types")
    .select("id, name, size, category, tools!inner(status)")
    .eq("workshop_id", caller.workshopId).neq("tools.status", "removed")
    .order("name").order("size").limit(1000);
  if (types.error) throw types.error;
  // recognize ile aynı sınır: adları şişirilmiş liste isteği pahalılaştırmasın.
  let room = 60_000;
  const catalog: CatalogType[] = types.data.filter((t) =>
    (room -= `${t.name}${t.size ?? ""}${t.category}`.length + 12) > 0
  );

  const answer = await ask(
    caller,
    "count",
    (model) => buildRequest(model, photo, catalog),
    (message) => readAnswer(message, photo, catalog),
  );
  if (answer instanceof Response) return answer;
  return json({ recognitionId: answer.recordId, seen: answer.value.length });
});
