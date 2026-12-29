import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import type { Caller } from "./caller.ts";
import { env, json } from "./http.ts";

export class NoAnswer extends Error {}

/** Yeniden deneme dahil. Telefon 45 saniye bekler; sonrasında gelen cevap boşa masraftır. */
const TOTAL_MS = 42_000;

/** Alet adını kişiler yazar; satır kırıp listeye sahte satır ekleyemesin. */
export const oneLine = (text: string) => text.replace(/\s+/g, " ");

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
 * Sınırlardan yer ayırır (start_recognition), Claude'a sorar ve sonucu kaydeder. Olmazsa telefona dönecek
 * hata cevabını verir. Fotoğraf kayda yazılmaz.
 */
export async function ask<T>(
  { admin, id: userId }: Caller,
  kind: "take" | "return" | "count",
  request: (model: string) => Anthropic.MessageCreateParamsNonStreaming,
  read: (message: Anthropic.Message) => T,
): Promise<{ recordId: string; value: T } | Response> {
  // Yer ayrılamazsa Claude'a hiç sorulmaz: sınır tutmuyorsa masraf da olmamalı.
  const started = await admin.rpc("start_recognition", { p_user: userId, p_kind: kind });
  if (started.error) {
    const limit = ["daily_limit", "monthly_limit"].find((c) => c === started.error.message);
    if (limit) return json({ error: limit }, 429);
    throw started.error;
  }
  const recordId = started.data as string;
  const save = async (row: Record<string, unknown>) => {
    const { error } = await admin.from("recognitions").update({ error: null, ...row }).eq("id", recordId);
    if (error) console.error("recognitions kaydı yazılamadı", error.message);
  };

  try {
    // Model kodda değil ayarda durur (README → Tanıma modeli). Kabul edilen sınır:
    // fotoğraf API sağlayıcısında en fazla 30 gün, geçici olarak saklanabilir.
    const client = new Anthropic({
      apiKey: env("ANTHROPIC_API_KEY"),
      baseURL: Deno.env.get("ANTHROPIC_BASE_URL") || undefined,
      maxRetries: 1,
    });
    const message = await client.messages.create(request(env("RECOGNITION_MODEL")), {
      signal: AbortSignal.timeout(TOTAL_MS),
    });
    const usage = {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
    };
    try {
      const value = read(message);
      await save({ result: value, ...usage });
      return { recordId, value };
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
