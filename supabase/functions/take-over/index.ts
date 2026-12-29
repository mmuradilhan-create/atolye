// POST { email, password } → kendisine önerilen atölyeyi devralır.
// Sahibe giriş kodu verecek kimse yoktur; bu yüzden e-posta ve şifresi olmadan sahip olunamaz.
// Şifre değişince kişinin bütün oturumları kapanır, uygulama yeni bilgilerle yeniden girer.
import { getCaller } from "../_shared/caller.ts";
import { cors, json } from "../_shared/http.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const caller = await getCaller(req);
  if (!caller) return json({ error: "not_member" }, 401);

  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "email_invalid" }, 400);
  if (password.length < 8) return json({ error: "password_weak" }, 400);

  const refused = (error: { code?: string; message: string }) => {
    if (error.code === "P0001") return json({ error: error.message }, 400);
    console.error("devralınmadı", error.message);
    return json({ error: "unknown" }, 500);
  };
  const check = await caller.admin.rpc("check_take_over", { p_user: caller.id, p_email: email });
  if (check.error) return refused(check.error);
  const login = await caller.admin.auth.admin.updateUserById(caller.id, {
    email, password, email_confirm: true,
  });
  if (login.error) {
    if (login.error.code === "weak_password") return json({ error: "password_weak" }, 400);
    return refused({ message: login.error.message });
  }
  const { error } = await caller.admin.rpc("accept_workshop", { p_user: caller.id });
  return error ? refused(error) : json({ ok: true });
});
