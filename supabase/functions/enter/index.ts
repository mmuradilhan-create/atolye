// POST { code, look: true } → kod kime ait: { name, workshop, role, by, login, email }
// POST { code }             → { access_token, refresh_token }
// Oturumsuz çağrılır; yetki kodun kendisidir (8 hane, tek kullanımlık, süreli).
import { cors, json } from "../_shared/http.ts";
import { serverClient, serverKey } from "../_shared/server.ts";

type Peek = {
  kind: "invite" | "login";
  state: "ok" | "code_used" | "code_expired" | "too_many_tries";
  /** Yeni atölye açan davet: sahibi e-posta ve şifreyle kaydolur, buradan oturum açılmaz. */
  opens: boolean;
  email: string;
  name: string;
  role: "member" | "manager";
  workshop: string;
  by: string | null;
};

/** E-postasız hesapların adresi (create_invite). */
const NO_EMAIL = "@kod.atolye.invalid";

/** Yanlış deneme sınırı için isteğin geldiği yerin özeti; adresin kendisi saklanmaz. */
async function source(req: Request): Promise<string | null> {
  // x-forwarded-for'un başını gönderen yazabilir, sonunu Supabase ekler.
  const ip = req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  if (!ip) return null;
  // IPv6'da bir hat milyarlarca adres kullanabilir; hattı ilk dört öbek gösterir.
  const line = ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip;
  const text = new TextEncoder().encode(`${serverKey()} ${line}`);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", text))));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{8}$/.test(code)) return json({ error: "code_invalid" }, 400);

  const admin = serverClient();
  const from = await source(req);
  const { data, error } = from
    ? await admin.rpc("try_code", { p_code: code, p_source: from })
    : await admin.rpc("peek_code", { p_code: code });
  if (error) {
    console.error("kod okunamadı", error.message);
    return json({ error: "unknown" }, 500);
  }
  const found = data as Peek | null;
  if (!found) return json({ error: "code_invalid" }, 400);
  if (found.state !== "ok") {
    return json({ error: found.state }, found.state === "too_many_tries" ? 429 : 400);
  }

  if (body.look === true) {
    const { name, workshop, role, by } = found;
    return json({
      name, workshop, role, by, login: found.kind === "login", email: found.opens ? found.email : null,
    });
  }
  if (found.opens) return json({ error: "code_invalid" }, 400);

  let email: string | null = found.email;
  if (found.kind === "login") {
    email = (await admin.rpc("use_login_code", { p_code: code })).data;
    if (!email) return json({ error: "code_used" }, 400);
  } else {
    // Daveti veritabanı harcar (handle_new_user); aynı anda gelen ikinci istek burada reddedilir.
    const created = await admin.auth.admin.createUser({
      email, email_confirm: true, user_metadata: { invite_code: code },
    });
    if (created.error) {
      console.error("hesap açılmadı", created.error.message);
      return json({ error: "code_used" }, 400);
    }
  }

  // Kod harcandı; oturum açılamazsa (Supabase'in giriş sınırı dolmuş olabilir) kişi açıkta kalmasın.
  const giveBack = async (what: string, why?: string) => {
    console.error(what, why);
    const back = await admin.rpc("give_code_back", { p_code: code });
    if (back.error) console.error("kod geri verilmedi", back.error.message);
    return json({ error: "unknown" }, 500);
  };
  const makeKey = () => admin.auth.admin.generateLink({ type: "magiclink", email });
  let link = await makeKey();
  // E-postasız hesabın şifresi yoktur; eski telefonu eline geçiren bir şifre koyduysa geçmesin.
  // Şifre değişince üretilmiş anahtar da geçersiz olur, yenisi gerekir.
  if (!link.error && found.kind === "login" && email.endsWith(NO_EMAIL)) {
    const reset = await admin.auth.admin.updateUserById(link.data.user.id, { password: crypto.randomUUID() });
    if (reset.error) return await giveBack("eski şifre silinmedi", reset.error.message);
    link = await makeKey();
  }
  if (link.error) return await giveBack("oturum anahtarı üretilmedi", link.error.message);
  // Ayrı istemci: oturum açan istemcinin sonraki istekleri sunucu yetkisiyle değil, kişininkiyle gider.
  const { data: { session }, error: refused } = await serverClient().auth.verifyOtp({
    type: "magiclink", token_hash: link.data.properties.hashed_token,
  });
  if (!session) return await giveBack("oturum açılmadı", refused?.message);
  // Telefonu kaybolan kişinin eski telefonu açık kalmasın.
  if (found.kind === "login") {
    const out = await admin.auth.admin.signOut(session.access_token, "others");
    if (out.error) console.error("eski oturum kapanmadı", out.error.message);
  }
  return json({ access_token: session.access_token, refresh_token: session.refresh_token });
});
