// POST { base64, width, height } → { recognitionId, tools: Detection[] }
//
// Gizlilik: fotoğraf burada diske veya kayda yazılmaz. Claude'a yalnızca
// küçültülmüş fotoğraf ve alet adları gider; kişi adı, e-posta, tarih gitmez.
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

  let photo;
  try {
    photo = checkPhoto(await req.json());
  } catch (e) {
    if (e instanceof BadPhoto || e instanceof SyntaxError) {
      return json({ error: "photo_invalid" }, 400);
    }
    throw e;
  }

  // Yalnızca hâlâ en az bir aleti olan veya bitip yenisi beklenen türler; kaldırılanlar önerilmez.
  const types = await caller.admin.from("tool_types")
    .select("id, name, size, category, tools!inner(status, finished_at)")
    .eq("workshop_id", caller.workshopId)
    .or("status.neq.removed,finished_at.not.is.null", { referencedTable: "tools" })
    .order("name").limit(1000);
  if (types.error) throw types.error;
  // Sınır istek sayısınadır; adları şişirilmiş liste her isteği pahalılaştırmasın. Olağan 1000 alet
  // 40.000 karakter tutar.
  let room = 60_000;
  const catalog: CatalogType[] = types.data.filter((t) =>
    (room -= `${t.name}${t.size ?? ""}${t.category}`.length + 12) > 0
  );

  const answer = await ask(
    caller,
    "take",
    (model) => buildRequest(model, photo, catalog),
    (message) => readAnswer(message, photo, catalog),
  );
  if (answer instanceof Response) return answer;
  return json({ recognitionId: answer.recordId, tools: answer.value });
});
