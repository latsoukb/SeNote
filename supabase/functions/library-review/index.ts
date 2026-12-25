// Edge Function `library-review` : lit le PDF déposé (côté serveur, jamais le texte envoyé par l'appareil),
// le soumet au filtre et range le document. Déploiement : supabase functions deploy library-review
import { createClient } from "npm:@supabase/supabase-js@2";
import { extractText, getDocumentProxy } from "npm:unpdf@0.12";
import { loadProviders } from "../senia-chat/providers.ts";
import { decide, type Message } from "./core.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
  auth: { persistSession: false },
});
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey, x-client-info" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const ask = async (messages: Message[]) => {
  for (const p of loadProviders((n) => Deno.env.get(n))) {
    try {
      const res = await fetch(p.url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
        body: JSON.stringify({ model: p.models.text, messages, temperature: 0 }),
        signal: AbortSignal.timeout(20000),
      });
      const answer = res.ok ? (await res.json())?.choices?.[0]?.message?.content : "";
      if (answer) return String(answer);
    } catch (e) {
      console.log(`[library-review] ${p.id} indisponible : ${e instanceof Error ? e.message : e}`);
    }
  }
  throw new Error("aucun fournisseur");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
    const { data: auth } = await admin.auth.getUser(token);
    if (!auth?.user) return json({ error: "unauthorized" }, 401);
    const { id } = await req.json();
    const { data: row } = await admin.from("library_submissions").select("*").eq("id", id).eq("user_id", auth.user.id).eq("status", "pending").single();
    if (!row) return json({ error: "not_found" }, 404);
    let text = "";
    let pages = 0;
    try {
      const { data: file } = await admin.storage.from("library").download(row.file_path);
      const pdf = await getDocumentProxy(new Uint8Array(await file!.arrayBuffer()));
      pages = pdf.numPages;
      text = String((await extractText(pdf, { mergePages: true })).text);
    } catch (e) {
      console.log(`[library-review] lecture impossible : ${e instanceof Error ? e.message : e}`);
    }
    const decision = await decide(row, text, pages, ask);
    await admin.from("library_submissions").update(decision).eq("id", row.id).eq("status", "pending");
    return json({ status: decision.status });
  } catch (e) {
    console.error(`[library-review] ${e instanceof Error ? e.message : e}`);
    return json({ error: "internal" }, 500);
  }
});
