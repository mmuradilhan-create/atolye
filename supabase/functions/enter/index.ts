// POST { code, look: true } → kod kime ait: { name, workshop, role, by, login, email }
// POST { code }             → { access_token, refresh_token }
// Oturumsuz çağrılır; yetki kodun kendisidir (8 hane, tek kullanımlık, süreli).
import { cors, json } from "../_shared/http.ts";
import { serverClient } from "../_shared/server.ts";

type Peek = {
  kind: "invite" | "login";
  state: "ok" | "code_used" | "code_expired";
  /** Yeni atölye açan davet: sahibi e-posta ve şifreyle kaydolur, buradan oturum açılmaz. */
  opens: boolean;
  email: string;
  name: string;
  role: "member" | "manager";
  workshop: string;
  by: string | null;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{8}$/.test(code)) return json({ error: "code_invalid" }, 400);

  const admin = serverClient();
  const { data, error } = await admin.rpc("peek_code", { p_code: code });
  if (error) {
    console.error("kod okunamadı", error.message);
    return json({ error: "unknown" }, 500);
  }
  const found = data as Peek | null;
  if (!found) return json({ error: "code_invalid" }, 400);
  if (found.state !== "ok") return json({ error: found.state }, 400);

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

  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) {
    console.error("oturum anahtarı üretilmedi", link.error.message);
    return json({ error: "unknown" }, 500);
  }
  // Ayrı istemci: oturum açan istemcinin sonraki istekleri sunucu yetkisiyle değil, kişininkiyle gider.
  const { data: { session }, error: refused } = await serverClient().auth.verifyOtp({
    type: "magiclink", token_hash: link.data.properties.hashed_token,
  });
  if (!session) {
    console.error("oturum açılmadı", refused?.message);
    return json({ error: "unknown" }, 500);
  }
  // Telefonu kaybolan kişinin eski telefonu açık kalmasın.
  if (found.kind === "login") {
    const out = await admin.auth.admin.signOut(session.access_token, "others");
    if (out.error) console.error("eski oturum kapanmadı", out.error.message);
  }
  return json({ access_token: session.access_token, refresh_token: session.refresh_token });
});
