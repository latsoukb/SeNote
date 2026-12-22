// Retour dans l'app : « mon paiement est-il passé ? ». La réponse vient de la base ou de GeniusPay.
import { json, openSession } from "../_shared/http.ts";
import type { User } from "../_shared/http.ts";
import { reconcile } from "../_shared/reconcile.ts";
import type { PaymentRow, ReconcileDeps } from "../_shared/reconcile.ts";

export interface Deps extends ReconcileDeps {
  getUser(token: string): Promise<User | null>;
  findPayment(column: "reference", value: string): Promise<PaymentRow | null>;
}

export async function handleVerifyPayment(req: Request, deps: Deps): Promise<Response> {
  const session = await openSession(req, deps.getUser);
  if (session instanceof Response) return session;
  const { user, body } = session;

  const reference = typeof body.reference === "string" ? body.reference : "";
  if (!/^sn_[a-z0-9]{1,64}$/i.test(reference)) return json(400, { error: "invalid_reference" });

  try {
    const row = await deps.findPayment("reference", reference);
    // Le paiement d'un autre compte est traité comme inexistant.
    if (!row || row.user_id !== user.id) return json(404, { error: "unknown_payment" });
    const state = row.status === "succeeded"
      ? "confirmed"
      : row.status === "refunded"
      ? "refunded"
      : await reconcile(row, deps);
    return json(200, { state, plan: row.plan });
  } catch (err) {
    deps.log(`erreur : ${err instanceof Error ? err.message : "inconnue"}`);
    return json(502, { error: "verification_unavailable" });
  }
}
