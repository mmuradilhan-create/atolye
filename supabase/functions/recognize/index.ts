// POST { base64, width, height } → { recognitionId, tools: Detection[] }
//
// Gizlilik: fotoğraf burada diske veya kayda yazılmaz. Claude'a yalnızca
// küçültülmüş fotoğraf ve alet adları gider; kişi adı, e-posta, tarih gitmez.
import Anthropic from "@anthropic-ai/sdk";
import { cors, env, json } from "../_shared/http.ts";
import { getCaller } from "../_shared/caller.ts";
import {
  BadPhoto,
  buildRequest,
  type CatalogType,
  checkPhoto,
  NoAnswer,
  readAnswer,
} from "./core.ts";

/** Hatalı bir telefonun faturayı şişirmemesi için kişi başı günlük sınır. */
const DAILY_LIMIT = 80;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const caller = await getCaller(req);
  if (!caller) return json({ error: "not_member" }, 401);
  const { admin, id: userId } = caller;

  let photo;
  try {
    photo = checkPhoto(await req.json());
  } catch (e) {
    if (e instanceof BadPhoto || e instanceof SyntaxError) {
      return json({ error: "photo_invalid" }, 400);
    }
    throw e;
  }

  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const used = await admin.from("recognitions").select("id", { count: "exact", head: true })
    .eq("user_id", userId).gte("created_at", dayAgo);
  if (used.error) throw used.error;
  if ((used.count ?? 0) >= DAILY_LIMIT) return json({ error: "daily_limit" }, 429);

  // Yalnızca hâlâ en az bir aleti olan türler; kaldırılanlar önerilmez.
  const types = await admin.from("tool_types")
    .select("id, name, size, category, tools!inner(status)")
    .neq("tools.status", "removed").order("name").limit(1000);
  if (types.error) throw types.error;
  const catalog: CatalogType[] = types.data;

  const save = async (row: Record<string, unknown>) => {
    const { data, error } = await admin.from("recognitions")
      .insert({ user_id: userId, ...row }).select("id").single();
    if (error) console.error("recognitions kaydı yazılamadı", error.message);
    return data?.id ?? null;
  };

  try {
    // Model kodda değil ayarda durur (README → Tanıma modeli). Kabul edilen sınır:
    // fotoğraf API sağlayıcısında en fazla 30 gün, geçici olarak saklanabilir.
    const client = new Anthropic({
      apiKey: env("ANTHROPIC_API_KEY"),
      baseURL: Deno.env.get("ANTHROPIC_BASE_URL") || undefined,
      timeout: 60_000,
      maxRetries: 1,
    });
    const message = await client.messages.create(
      buildRequest(env("RECOGNITION_MODEL"), photo, catalog),
    );
    const usage = {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
    };
    try {
      const tools = readAnswer(message, photo, catalog);
      return json({ recognitionId: await save({ result: tools, ...usage }), tools });
    } catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      await save({ error: e.message, ...usage });
      return json({ error: "no_answer" }, 502);
    }
  } catch (e) {
    // API'nin hata metni loga gider, telefona gitmez.
    const detail = e instanceof Anthropic.APIError ? `api:${e.status}` : "internal";
    console.error("tanıma başarısız", e instanceof Error ? e.message : e);
    await save({ error: detail });
    return json({ error: "recognition_failed" }, 502);
  }
});
