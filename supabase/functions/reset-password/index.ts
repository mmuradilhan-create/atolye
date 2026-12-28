// POST { userId } → { password }
// E-posta altyapısı olmadan "şifremi unuttum": admin geçici şifre üretip kişiye iletir.
import { cors, json } from "../_shared/http.ts";
import { getCaller } from "../_shared/caller.ts";

const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function temporaryPassword(): string {
  let out = "";
  while (out.length < 10) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    if (byte < ALPHABET.length * 8) out += ALPHABET[byte % ALPHABET.length];
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const caller = await getCaller(req);
  if (!caller?.isAdmin) return json({ error: "not_admin" }, 403);

  const body = await req.json().catch(() => null);
  const userId = body?.userId;
  if (typeof userId !== "string") return json({ error: "not_found" }, 400);

  // Şifre servis yetkisiyle değişir; kişi adminin kendi atölyesinden değilse dokunulmaz.
  const target = await caller.admin.from("profiles").select("id")
    .eq("id", userId).eq("workshop_id", caller.workshopId).maybeSingle();
  if (!target.data) return json({ error: "not_found" }, 400);

  const password = temporaryPassword();
  const { error } = await caller.admin.auth.admin.updateUserById(userId, { password });
  if (error) {
    console.error("şifre değişmedi", error.message);
    return json({ error: "not_found" }, 400);
  }
  return json({ password });
});
