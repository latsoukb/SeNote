// Création d'un paiement. Le client ne choisit qu'un nom d'offre : le montant vient d'ici.
import { isPlan, PLAN_AMOUNTS } from "../_shared/geniuspay.ts";
import type { Environment, GeniusPayClient, Plan } from "../_shared/geniuspay.ts";
import { json, openSession } from "../_shared/http.ts";
import type { User } from "../_shared/http.ts";

/** Tentatives encore en attente tolérées par compte et par heure. */
export const MAX_PENDING_PER_HOUR = 10;

export interface Deps {
  environment: Environment;
  /** Adresse web de SeNote pour le retour après paiement ; vide = pas de redirection. */
  appUrl: string;
  /** En sandbox, seuls ces comptes peuvent payer (un paiement simulé donne un vrai Premium). */
  testEmails: string[];
  getUser(token: string): Promise<User | null>;
  isLifetime(userId: string): Promise<boolean>;
  countRecentPending(userId: string): Promise<number>;
  insertPayment(row: { user_id: string; user_email: string; plan: Plan; amount_xof: number; environment: Environment }): Promise<string>;
  setProviderRef(reference: string, providerRef: string): Promise<void>;
  markFailed(reference: string): Promise<void>;
  createPayment: GeniusPayClient["createPayment"];
  log(message: string): void;
}

const returnUrl = (appUrl: string, reference: string, outcome: "ok" | "echec", native: boolean) => {
  const url = new URL(`${appUrl.replace(/\/+$/, "")}/premium`);
  url.searchParams.set("paiement", reference);
  url.searchParams.set("retour", outcome);
  if (native) url.searchParams.set("app", "1");
  return url.toString();
};

export async function handleCreatePayment(req: Request, deps: Deps): Promise<Response> {
  const session = await openSession(req, deps.getUser);
  if (session instanceof Response) return session;
  const { user, body } = session;

  const plan = body.plan;
  if (!isPlan(plan)) return json(400, { error: "invalid_plan" });
  if (deps.environment === "sandbox" && !deps.testEmails.includes(user.email.toLowerCase())) {
    return json(403, { error: "sandbox_only" });
  }

  let reference = "";
  try {
    if (await deps.isLifetime(user.id)) return json(409, { error: "already_lifetime" });
    if (await deps.countRecentPending(user.id) >= MAX_PENDING_PER_HOUR) return json(429, { error: "too_many" });

    const amount = PLAN_AMOUNTS[plan];
    reference = await deps.insertPayment({
      user_id: user.id, user_email: user.email, plan, amount_xof: amount, environment: deps.environment,
    });

    const payment = await deps.createPayment({
      amount,
      currency: "XOF",
      description: `SeNote Premium (${{ monthly: "mensuel", yearly: "annuel", lifetime: "à vie" }[plan]})`,
      metadata: { user_id: user.id, plan, reference },
      ...(deps.appUrl
        ? {
          success_url: returnUrl(deps.appUrl, reference, "ok", body.native === true),
          error_url: returnUrl(deps.appUrl, reference, "echec", body.native === true),
        }
        : {}),
    });
    const url = payment.checkout_url ?? payment.payment_url ?? "";
    if (!payment.reference || !url.startsWith("https://") || payment.environment !== deps.environment) {
      throw new Error("réponse GeniusPay inattendue");
    }
    await deps.setProviderRef(reference, payment.reference);
    deps.log(`ref=${reference} plan=${plan} créé (${deps.environment})`);
    return json(200, { url, reference });
  } catch (err) {
    deps.log(`échec création : ${err instanceof Error ? err.message : "inconnu"}`);
    if (reference) await deps.markFailed(reference).catch(() => {});
    return json(502, { error: "payment_unavailable" });
  }
}
