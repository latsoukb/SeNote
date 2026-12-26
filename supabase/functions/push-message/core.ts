// Envoie la notification d'un message d'ami. Aucune session : la fonction ne reçoit qu'un identifiant de message,
// que la base « réserve » (une seule fois) ; un appel répété ou inventé ne fait rien.

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  /** Abonnement de moins de dix minutes. */
  fresh?: boolean;
}

export interface Claim {
  sender: string;
  name: string;
  body: string;
  unread: number;
  subscriptions: Subscription[];
}

export interface Deps {
  claim(id: string): Promise<Claim | null>;
  /** Renvoie le code HTTP du service de notification. */
  send(sub: Subscription, payload: string, topic: string): Promise<number>;
  forget(endpoint: string): Promise<void>;
  wait(ms: number): Promise<void>;
  log(message: string): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const EXCERPT = 120;
// Le service de Google répond parfois « 410 » à un abonnement tout neuf, puis l'accepte quelques secondes après.
export const RETRY_MS = 15_000;
const gone = (status: number) => status === 404 || status === 410;

/** Début du message, sur une ligne, coupé sans casser un emoji. */
export const excerpt = (text: string) => {
  const chars = Array.from(String(text).replace(/\s+/g, " ").trim());
  return chars.length > EXCERPT ? `${chars.slice(0, EXCERPT - 1).join("")}…` : chars.join("");
};

export const payloadFor = (c: Claim) =>
  JSON.stringify({ type: "message", from: c.sender, title: c.name, body: excerpt(c.body), unread: c.unread });

export async function handlePushMessage(req: Request, deps: Deps): Promise<Response> {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const input = await req.json().catch(() => null);
  const id = typeof input?.id === "string" ? input.id : "";
  if (!UUID.test(id)) return new Response(null, { status: 400 });
  try {
    const claim = await deps.claim(id);
    if (!claim) return new Response(null, { status: 204 });
    const payload = payloadFor(claim);
    // Même « sujet » par expéditeur : un appareil éteint ne reçoit que la dernière, avec le nombre de non lus.
    const topic = claim.sender.replaceAll("-", "").slice(0, 32);
    await Promise.all(claim.subscriptions.map(async (sub) => {
      try {
        let status = await deps.send(sub, payload, topic);
        if (sub.fresh && gone(status)) {
          await deps.wait(RETRY_MS);
          status = await deps.send(sub, payload, topic);
        }
        // Un abonnement neuf n'est jamais effacé sur une seule réponse.
        if (gone(status) && !sub.fresh) await deps.forget(sub.endpoint);
        else if (status >= 300) deps.log(`service de notification : ${status}`);
      } catch (err) {
        deps.log(`envoi impossible : ${err instanceof Error ? err.message : "inconnu"}`);
      }
    }));
    return new Response(null, { status: 204 });
  } catch (err) {
    deps.log(`erreur : ${err instanceof Error ? err.message : "inconnue"}`);
    return new Response(null, { status: 500 });
  }
}
