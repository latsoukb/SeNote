// Accès à la base avec la clé service_role : serveur uniquement.
import { createClient } from "npm:@supabase/supabase-js@2";
import type { PaymentRow, ReconcileDeps } from "./reconcile.ts";

export const admin = createClient(
  Deno.env.get("SUPABASE_URL") ?? "",
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  { auth: { persistSession: false } },
);

const COLUMNS = "reference, user_id, plan, amount_xof, status, provider_ref";

const check = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
  if (error) throw new Error(error.message);
  return data;
};

export const getUser = async (token: string) => {
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return { id: data.user.id, email: data.user.email ?? "" };
};

export const findPayment = async (column: "reference" | "provider_ref", value: string) =>
  check(await admin.from("payments").select(COLUMNS)
    .eq("provider", "geniuspay").eq(column, value).maybeSingle()) as PaymentRow | null;

export const apply: ReconcileDeps["apply"] = async (row, status) =>
  check(await admin.rpc("apply_payment_event", {
    p_reference: row.reference,
    p_provider: "geniuspay",
    p_provider_ref: row.provider_ref,
    p_status: status,
    p_amount_xof: row.amount_xof,
  }));

export const setProviderStatus: ReconcileDeps["setProviderStatus"] = async (reference, status) => {
  check(await admin.from("payments")
    .update({ provider_status: status, updated_at: new Date().toISOString() })
    .eq("reference", reference));
};
