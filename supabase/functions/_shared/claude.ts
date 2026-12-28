import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { Caller } from "./caller.ts";
import { env, json } from "./http.ts";

/** Hatalı bir telefonun faturayı şişirmemesi için kişi başı günlük sınır. */
const DAILY_LIMIT = 80;

export class NoAnswer extends Error {}

export function parseAnswer<T extends z.ZodType>(
  message: Pick<Anthropic.Message, "stop_reason" | "content">,
  shape: T,
): z.infer<T> {
  if (message.stop_reason !== "end_turn") throw new NoAnswer(`stop:${message.stop_reason}`);
  const text = message.content.filter((b) => b.type === "text").at(-1);
  if (!text) throw new NoAnswer("empty");
  let value: unknown;
  try {
    value = JSON.parse(text.text);
  } catch {
    throw new NoAnswer("bad_json");
  }
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new NoAnswer("bad_shape");
  return parsed.data;
}

/**
 * Günlük sınırı denetler, Claude'a sorar ve sonucu kaydeder. Olmazsa telefona dönecek
 * hata cevabını verir. Fotoğraf kayda yazılmaz.
 */
export async function ask<T>(
  { admin, id: userId, workshopId }: Caller,
  kind: "take" | "return",
  request: (model: string) => Anthropic.MessageCreateParamsNonStreaming,
  read: (message: Anthropic.Message) => T,
): Promise<{ recordId: string | null; value: T } | Response> {
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const used = await admin.from("recognitions").select("id", { count: "exact", head: true })
    .eq("user_id", userId).gte("created_at", dayAgo);
  if (used.error) throw used.error;
  if ((used.count ?? 0) >= DAILY_LIMIT) return json({ error: "daily_limit" }, 429);

  const save = async (row: Record<string, unknown>): Promise<string | null> => {
    const { data, error } = await admin.from("recognitions")
      .insert({ user_id: userId, workshop_id: workshopId, kind, ...row }).select("id").single();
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
    const message = await client.messages.create(request(env("RECOGNITION_MODEL")));
    const usage = {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
    };
    try {
      const value = read(message);
      return { recordId: await save({ result: value, ...usage }), value };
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
}
