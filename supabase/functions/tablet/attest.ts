// Vérifie la preuve matérielle d'une tablette Android (« key attestation »). Sans dépendance à Deno : testable avec `node --test`.
//
// La puce crée une clé qui ne peut pas en sortir, et la signe avec des certificats qui remontent à Google. On exige :
// racine de Google, aucun certificat révoqué, clé née dans la puce, Android d'origine et verrouillé, et l'application
// SeNote signée par SeNote. Une valeur manquante ou inattendue = refus.

interface Curve { verify(signature: Uint8Array, digest: Uint8Array, key: Uint8Array, options: { format: "der"; prehash: false; lowS: false }): boolean }
/** @noble/curves : la cryptographie de Deno refuse certains mélanges courbe/empreinte que Google utilise. */
export interface Curves { p256: Curve; p384: Curve }

export interface Policy {
  curves: Curves;
  roots: string[]; // PEM
  revoked: Set<string>; // numéros de série des certificats, hexadécimal sans zéros devant
  packageName: string;
  signature: string; // SHA-256 du certificat qui signe l'APK, hexadécimal
  now?: number;
}
export interface Device {
  publicKey: string; // SPKI, base64
  keyId: string;
  serial: string | null;
  model: string;
}
export class Refused extends Error {}
const refuse = (why: string): never => {
  throw new Refused(why);
};

/* ── DER ── */
interface Node { cls: number; tag: number; raw: Uint8Array; body: Uint8Array }
const read = (b: Uint8Array, at = 0): { node: Node; end: number } => {
  let i = at;
  const need = (): number => (i < b.length ? b[i++] : refuse("der"));
  const first = need();
  let tag = first & 0x1f;
  if (tag === 0x1f) {
    tag = 0;
    let x: number;
    do {
      x = need();
      tag = tag * 128 + (x & 0x7f);
      if (tag > 100000) refuse("der");
    } while (x & 0x80);
  }
  let len = need();
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 3) refuse("der");
    len = 0;
    for (let k = 0; k < n; k++) len = len * 256 + need();
  }
  if (i + len > b.length) refuse("der");
  return { node: { cls: first >> 6, tag, raw: b.subarray(at, i + len), body: b.subarray(i, i + len) }, end: i + len };
};
const parse = (b: Uint8Array): Node => {
  const { node, end } = read(b);
  if (end !== b.length) refuse("der");
  return node;
};
const kids = (n: Node | Uint8Array): Node[] => {
  const b = n instanceof Uint8Array ? n : n.body;
  const out: Node[] = [];
  for (let i = 0; i < b.length;) {
    const { node, end } = read(b, i);
    out.push(node);
    i = end;
  }
  return out;
};
export const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const text = (b: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(b);
const int = (n: Node | undefined): number => {
  if (!n || n.body.length === 0 || n.body.length > 6 || n.body[0] & 0x80) return refuse("der");
  return n.body.reduce((v, x) => v * 256 + x, 0);
};
export const sha256 = async (b: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource));
const b64 = (s: string): Uint8Array => {
  try {
    return Uint8Array.from(atob(s.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  } catch {
    return refuse("base64");
  }
};
const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const pemToDer = (pem: string) => b64(pem.replace(/-----[^-]+-----/g, ""));

/* ── Certificats ── */
const OID = {
  ecKey: "2a8648ce3d0201", p256: "2a8648ce3d030107", p384: "2b81040022",
  basicConstraints: "551d13", attestation: "2b06010401d679020111",
};
const SIG: Record<string, [string, string]> = {
  "2a8648ce3d040302": ["EC", "SHA-256"], "2a8648ce3d040303": ["EC", "SHA-384"], "2a8648ce3d040304": ["EC", "SHA-512"],
  "2a864886f70d01010b": ["RSA", "SHA-256"], "2a864886f70d01010c": ["RSA", "SHA-384"], "2a864886f70d01010d": ["RSA", "SHA-512"],
};
interface Cert {
  tbs: Uint8Array; issuer: Uint8Array; subject: Uint8Array; spki: Uint8Array; serial: string; algorithm: string;
  signature: Uint8Array; notAfter: number; ca: boolean; attestation: Uint8Array | null;
}

const time = (n: Node): number => {
  const m = /^(\d{2}|\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text(n.body)) ?? refuse("date");
  const year = m[1].length === 4 ? Number(m[1]) : Number(m[1]) + (Number(m[1]) < 50 ? 2000 : 1900);
  return Date.UTC(year, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]));
};
const readCert = (der: Uint8Array): Cert => {
  const [tbs, alg, sig] = kids(parse(der));
  if (!sig || sig.tag !== 3 || sig.body[0] !== 0) refuse("certificat");
  const f = kids(tbs);
  if (f[0]?.cls === 2) f.shift(); // version
  const [serial, inner, issuer, validity, subject, spki, ...rest] = f;
  if (!spki || !same(inner.raw, alg.raw)) refuse("certificat");
  let ca = false;
  let attestation: Uint8Array | null = null;
  const box = rest.find((n) => n.cls === 2 && n.tag === 3);
  for (const e of box ? kids(kids(box)[0]) : []) {
    const parts = kids(e);
    const oid = hex(parts[0].body);
    const value = parts[parts.length - 1].body;
    if (oid === OID.basicConstraints) ca = kids(parse(value)).some((n) => n.cls === 0 && n.tag === 1 && n.body[0] === 0xff);
    if (oid === OID.attestation) {
      if (attestation) refuse("attestation en trop");
      attestation = value;
    }
  }
  return {
    tbs: tbs.raw, issuer: issuer.raw, subject: subject.raw, spki: spki.raw, serial: hex(serial.body).replace(/^0+/, ""),
    algorithm: hex(kids(alg)[0].body), signature: sig.body.subarray(1), notAfter: time(kids(validity)[1]), ca, attestation,
  };
};
const keyParts = (spki: Uint8Array) => {
  const [alg, key] = kids(parse(spki));
  const [type, curve] = kids(alg);
  return { type: hex(type.body), curve: curve ? hex(curve.body) : "", point: key.body.subarray(1) };
};
const isEc = (spki: Uint8Array) => keyParts(spki).type === OID.ecKey;
const ecVerify = async (curves: Curves, spki: Uint8Array, hash: string, data: Uint8Array, signature: Uint8Array) => {
  const k = keyParts(spki);
  if (k.type !== OID.ecKey) return false;
  const curve = k.curve === OID.p256 ? curves.p256 : k.curve === OID.p384 ? curves.p384 : refuse("courbe");
  const digest = new Uint8Array(await crypto.subtle.digest(hash, data as BufferSource));
  try {
    return curve.verify(signature, digest, k.point, { format: "der", prehash: false, lowS: false });
  } catch {
    return false;
  }
};
const signedBy = async (curves: Curves, c: Cert, issuer: Cert) => {
  if (!same(c.issuer, issuer.subject)) return false;
  const [family, hash] = SIG[c.algorithm] ?? refuse("algorithme");
  if (family === "EC") return await ecVerify(curves, issuer.spki, hash, c.tbs, c.signature);
  try {
    const key = await crypto.subtle.importKey("spki", issuer.spki as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, c.signature as BufferSource, c.tbs as BufferSource);
  } catch {
    return false;
  }
};

/** De la clé jusqu'à une racine de Google. Rend le certificat de la clé. */
const verifyChain = async (chain: string[], policy: Policy): Promise<Cert> => {
  if (!Array.isArray(chain) || chain.length < 2 || chain.length > 8 || chain.some((c) => typeof c !== "string" || c.length > 8000)) refuse("chaîne");
  const certs = chain.map((c) => readCert(b64(c)));
  const top = certs[certs.length - 1];
  // La racine est reconnue par sa clé, comme le demande Google : elle a été réémise plusieurs fois avec la même.
  const root = policy.roots.map((r) => readCert(pemToDer(r))).find((r) => same(r.spki, top.spki)) ?? refuse("racine inconnue");
  if (!(await signedBy(policy.curves, top, root))) refuse("racine");
  // Les certificats gravés en usine (racine RSA) dépassent parfois leur date sur de vieux appareils : Google les accepte.
  const dated = isEc(root.spki);
  for (let i = 0; i < certs.length; i++) {
    const c = certs[i];
    if (policy.revoked.has(c.serial)) refuse("certificat révoqué");
    if (i === 0) continue;
    // Le certificat gravé dans la puce n'est pas toujours marqué « autorité » (Sony, vieux Pixel) ; les suivants, si.
    if (!c.ca && i > 1) refuse("autorité");
    // Une seule attestation, celle de la clé elle-même : sinon une clé attestée pourrait en « attester » d'autres.
    if (c.attestation) refuse("attestation en trop");
    if (!(await signedBy(policy.curves, certs[i - 1], c))) refuse("signature");
    if (dated && c.notAfter < (policy.now ?? Date.now())) refuse("certificat expiré");
  }
  return certs[0];
};

/* ── Contenu de l'attestation ── */
interface Facts { level: number; keyLevel: number; challenge: Uint8Array; soft: Map<number, Node>; hard: Map<number, Node> }
const describe = (leaf: Cert): Facts => {
  const f = kids(parse(leaf.attestation ?? refuse("pas d’attestation")));
  if (f.length < 8) refuse("attestation");
  const tags = (n: Node) => {
    const m = new Map<number, Node>();
    for (const x of kids(n)) {
      if (x.cls !== 2 || m.has(x.tag)) refuse("attestation");
      m.set(x.tag, kids(x)[0]);
    }
    return m;
  };
  return { level: int(f[1]), keyLevel: int(f[3]), challenge: f[4].body, soft: tags(f[6]), hard: tags(f[7]) };
};

const checkHardware = (a: Facts) => {
  if (a.level < 1 || a.keyLevel < 1) refuse("clé hors de la puce");
  const rot = a.hard.get(704);
  const boot = rot ? kids(rot) : [];
  if (boot.length < 3) refuse("démarrage inconnu");
  if (boot[1].tag !== 1 || boot[1].body.length !== 1 || boot[1].body[0] !== 0xff) refuse("appareil déverrouillé");
  if (int(boot[2]) !== 0) refuse("Android modifié");
  if (int(a.hard.get(702)) !== 0) refuse("clé importée");
};
const checkApp = (a: Facts, policy: Policy) => {
  const id = a.soft.get(709) ?? refuse("application inconnue");
  const [packages, signatures] = kids(parse(id.body));
  const names = kids(packages).map((p) => text(kids(p)[0].body));
  const digests = kids(signatures).map((d) => hex(d.body));
  if (names.length !== 1 || names[0] !== policy.packageName) refuse("autre application");
  if (digests.length !== 1 || digests[0] !== policy.signature) refuse("application non signée par SeNote");
};
const field = (a: Facts, tag: number) => {
  const n = a.hard.get(tag);
  return n ? text(n.body).trim() : "";
};

/**
 * `chain` : la clé de SeNote. `idChain` : une clé créée par Android lui-même (SeNote gère la tablette), qui atteste le
 * numéro de série et le modèle ; son défi est `sha256(nonce ‖ clé de SeNote)`, donc elle ne vaut que pour cette clé.
 */
export const verifyDevice = async (nonce: string, chain: string[], idChain: string[] | null, policy: Policy): Promise<Device> => {
  const leaf = await verifyChain(chain, policy);
  const facts = describe(leaf);
  if (!same(facts.challenge, new TextEncoder().encode(nonce))) refuse("défi");
  checkHardware(facts);
  checkApp(facts, policy);
  let serial: string | null = null;
  let model = field(facts, 717);
  if (idChain?.length) {
    const id = describe(await verifyChain(idChain, policy));
    const bound = new Uint8Array([...new TextEncoder().encode(nonce), ...leaf.spki]);
    if (!same(id.challenge, await sha256(bound))) refuse("défi du numéro");
    checkHardware(id);
    serial = field(id, 713) || null;
    model = field(id, 717) || model;
  }
  if (keyParts(leaf.spki).curve !== OID.p384) refuse("courbe");
  return { publicKey: toB64(leaf.spki), keyId: hex(await sha256(leaf.spki)), serial, model };
};

/** Signature faite par la puce avec la clé enregistrée. */
export const verifyProof = async (curves: Curves, publicKey: string, message: string, signature: string) => {
  try {
    return await ecVerify(curves, b64(publicKey), "SHA-384", new TextEncoder().encode(message), b64(signature));
  } catch {
    return false;
  }
};
