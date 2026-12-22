// Met notre ligne `payments` d'accord avec GeniusPay. Utilisée par le webhook ET par le retour
// dans l'app : le statut vient toujours de l'API GeniusPay, jamais de ce qu'on nous envoie.
import type { Environment, GeniusPayment, Plan } from "./geniuspay.ts";

export interface PaymentRow {
  reference: string;
  user_id: string | null;
  plan: Plan;
  amount_xof: number;
  status: "pending" | "succeeded" | "failed" | "refunded";
  provider_ref: string | null;
}

export type ApplyResult =
  | "applied" | "already_applied" | "refund_recorded" | "failed_recorded"
  | "ignored" | "unknown_reference" | "amount_mismatch";

export type PaymentState = "confirmed" | "pending" | "failed" | "refunded" | "mismatch";

export interface ReconcileDeps {
  environment: Environment;
  getPayment(providerRef: string): Promise<GeniusPayment>;
  /** Appelle public.apply_payment_event (service_role). Lève une erreur si la base échoue. */
  apply(row: PaymentRow, status: "succeeded" | "failed" | "refunded"): Promise<ApplyResult>;
  setProviderStatus(reference: string, status: string): Promise<void>;
  log(message: string): void;
}

/** La transaction GeniusPay est-elle bien celle de notre ligne ? */
function matches(p: GeniusPayment, row: PaymentRow, environment: Environment): boolean {
  const meta = p.metadata ?? {};
  return p.environment === environment &&
    Number(p.amount) === row.amount_xof &&
    (p.currency ?? "XOF") === "XOF" &&
    (meta.reference === undefined || meta.reference === row.reference) &&
    (meta.plan === undefined || meta.plan === row.plan) &&
    (meta.user_id === undefined || row.user_id === null || meta.user_id === row.user_id);
}

export async function reconcile(row: PaymentRow, deps: ReconcileDeps): Promise<PaymentState> {
  if (!row.provider_ref) return "pending";
  const p = await deps.getPayment(row.provider_ref);
  if (!matches(p, row, deps.environment)) {
    deps.log(`ref=${row.reference} incohérente chez GeniusPay (montant, plan, compte ou environnement)`);
    return "mismatch";
  }

  const status = String(p.status ?? "");
  if (status === "completed") {
    const result = await deps.apply(row, "succeeded");
    deps.log(`ref=${row.reference} completed -> ${result}`);
    if (result === "applied" || result === "already_applied") {
      await deps.setProviderStatus(row.reference, status);
      return "confirmed";
    }
    return result === "ignored" ? "refunded" : "mismatch";
  }
  if (status === "failed" || status === "cancelled" || status === "expired" || status === "refunded") {
    const result = await deps.apply(row, status === "refunded" ? "refunded" : "failed");
    await deps.setProviderStatus(row.reference, status);
    deps.log(`ref=${row.reference} ${status} -> ${result}`);
    return status === "refunded" ? "refunded" : "failed";
  }
  return "pending";
}
