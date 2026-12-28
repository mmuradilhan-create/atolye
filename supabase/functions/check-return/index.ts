// POST { base64, width, height, loanIds } → { checkId, tools: { loan_id, seen, missing, box }[] }
//
// Bırakma fotoğrafını alış fotoğrafıyla karşılaştırır. Yalnızca söyler, kaydı değiştirmez:
// aletin düşmesi kişinin onayıyla return_tools içinde olur.
import { Buffer } from "node:buffer";
import { type Caller, getCaller } from "../_shared/caller.ts";
import { ask } from "../_shared/claude.ts";
import { cors, json } from "../_shared/http.ts";
import { BadPhoto, checkPhoto } from "../_shared/photo.ts";
import { buildRequest, type Expected, readAnswer } from "./core.ts";

const MAX_TOOLS = 50;
/** Aletler farklı günlerde alınmış olabilir; en çok aleti gösteren birkaç fotoğraf yeter. */
const MAX_TAKEN_PHOTOS = 3;

type Loan = {
  id: string;
  tools: { tool_types: { name: string; size: string | null } };
  checkouts: { photo_path: string };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const caller = await getCaller(req);
  if (!caller) return json({ error: "not_member" }, 401);

  let photo, loanIds: string[];
  try {
    const body = await req.json();
    photo = checkPhoto(body);
    loanIds = [...new Set<string>(Array.isArray(body.loanIds) ? body.loanIds : [])];
  } catch (e) {
    if (e instanceof BadPhoto || e instanceof SyntaxError) {
      return json({ error: "photo_invalid" }, 400);
    }
    throw e;
  }
  if (loanIds.length < 1 || loanIds.length > MAX_TOOLS || !loanIds.every(isUuid)) {
    return json({ error: "items_invalid" }, 400);
  }

  let query = caller.admin.from("loans")
    .select("id, tools(tool_types(name, size)), checkouts(photo_path)")
    .in("id", loanIds).eq("workshop_id", caller.workshopId).is("ended_at", null);
  if (caller.role !== "manager") query = query.eq("user_id", caller.id);
  const loans = await query.returns<Loan[]>();
  if (loans.error) throw loans.error;
  if (loans.data.length !== loanIds.length) return json({ error: "loan_gone" }, 409);

  const expected: Expected[] = loans.data
    .map((l) => ({ loanId: l.id, ...l.tools.tool_types }))
    .sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const takenPhotos = await loadTakenPhotos(caller, loans.data);

  const answer = await ask(
    caller,
    "return",
    (model) => buildRequest(model, photo, expected, takenPhotos),
    (message) => readAnswer(message, photo, expected),
  );
  if (answer instanceof Response) return answer;
  return json({ checkId: answer.recordId, tools: answer.value });
});

const isUuid = (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

async function loadTakenPhotos({ admin }: Caller, loans: Loan[]): Promise<string[]> {
  const count = new Map<string, number>();
  for (const { checkouts: { photo_path: path } } of loans) {
    count.set(path, (count.get(path) ?? 0) + 1);
  }
  const paths = [...count].sort((a, b) => b[1] - a[1]).slice(0, MAX_TAKEN_PHOTOS);
  const files = await Promise.all(paths.map(async ([path]) => {
    const { data, error } = await admin.storage.from("photos").download(path);
    // Alış fotoğrafı yalnızca yardımcıdır; açılmazsa kontrol onsuz sürer.
    if (error) console.error("alış fotoğrafı açılamadı", error.message);
    return data && Buffer.from(await data.arrayBuffer()).toString("base64");
  }));
  return files.filter((f) => f !== null);
}
