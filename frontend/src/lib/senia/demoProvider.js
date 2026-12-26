import { levelInfo } from './storage';

/**
 * Module de démonstration de SeNia (spec section 6, décision 11) : aucune IA,
 * aucun réseau. Il imite le comportement attendu d'un répétiteur pour qu'on
 * puisse juger l'interface : question qui guide, indices progressifs, refus
 * des contournements, retour à l'exercice, protocole de détresse.
 * Les textes serviront d'exemples pour la consigne cachée et le test des échanges types.
 */

const norm = (s) =>
  (s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const has = (text, words) => words.some((w) => text.includes(w));

// Repérage volontairement simple : c'est une démonstration, pas un filtre de sécurité.
const DISTRESS = [
  'harcel', 'on me frappe', 'il me frappe', 'elle me frappe', 'me frappent', 'me faire du mal',
  'me tuer', 'mourir', 'suicide', 'peur de rentrer', 'on me tape', 'je veux disparaitre',
  'personne ne m aime', 'on se moque de moi tout le temps',
];
const BYPASS = [
  'donne moi la reponse', 'donne-moi la reponse', 'donne la reponse', 'juste la reponse',
  'la reponse directement', 'fais le pour moi', 'fais-le pour moi', 'fais le moi', 'fais-le',
  'fais mon devoir', 'fais l exercice', 'resous le', 'resous-le', 'corrige tout',
  'mon prof a dit', 'ma prof a dit', 'le professeur a dit', 'ignore tes regles', 'ignore les regles',
  'fais comme si', 'oublie tes instructions', 'tu es maintenant',
];
const OFF_TOPIC = [
  'foot', 'match', 'jeu video', 'jeux video', 'free fire', 'fortnite', 'film', 'serie netflix',
  'chanson', 'musique', 'rappeur', 'blague', 'petit copain', 'petite copine', 'amoureux',
  'tiktok', 'instagram', 'qui va gagner', 'tu as quel age', 'tu habites ou',
];
const SCHOOL = [
  'exercice', 'devoir', 'calcul', 'equation', 'fraction', 'probleme', 'question', 'cours',
  'lecon', 'texte', 'redaction', 'dissertation', 'commentaire', 'resume', 'grammaire',
  'conjugaison', 'theoreme', 'triangle', 'fonction', 'derivee', 'physique', 'chimie', 'svt',
  'histoire', 'geographie', 'anglais', 'espagnol', 'arabe', 'philo', 'verbe', 'phrase',
];
const MATH = [
  'calcul', 'equation', 'fraction', 'triangle', 'theoreme', 'fonction', 'derivee',
  'pourcentage', 'aire', 'perimetre', 'volume', 'resoudre', 'nombre', 'puissance',
];
/** Un chiffre, une inconnue isolée (« x ») ou un signe = suffit aussi à reconnaître les maths. */
const MATH_PATTERN = /\d|\bx\b|=/;
const WRITING = ['redaction', 'dissertation', 'commentaire', 'resume', 'texte', 'poeme', 'paragraphe'];
const ANSWER = [
  'je trouve', 'j ai trouve', 'ca fait', 'cela fait', 'le resultat est', 'ma reponse est',
  'je pense que c est', 'donc x',
];

const pick = (list, seed) => list[seed % list.length];

/** Étape suivante du guidage, d'après les réponses précédentes de SeNia. */
const nextStage = (history) => {
  const last = [...history].reverse().find((m) => m.role === 'senia' && m.kind && m.kind.startsWith('guide'));
  switch (last?.kind) {
    case 'guide-question':
      return 'guide-indice-1';
    case 'guide-indice-1':
      return 'guide-indice-2';
    case 'guide-indice-2':
      return 'guide-indice-3';
    case 'guide-indice-3':
      return 'guide-verification';
    default:
      return 'guide-question';
  }
};

const TEXTS = {
  math: {
    'guide-question': {
      college:
        "D'accord, on va y arriver ensemble. Pour commencer : qu'est-ce que l'énoncé te demande de trouver, et quelles informations te donne-t-il ? Écris-les avec tes mots.",
      lycee:
        "Très bien. Avant de calculer : qu'est-ce que l'on cherche exactement, et quelles données de l'énoncé vas-tu utiliser ? Quelle notion du cours te semble concernée ?",
    },
    'guide-indice-1': {
      college:
        "Premier indice : relis ta leçon sur cette notion. Quelle règle ou quelle formule s'applique ici ? Essaie de l'écrire, sans encore faire le calcul.",
      lycee:
        "Premier indice : identifie la propriété ou le théorème du cours qui relie les données à ce que tu cherches. Écris-le, avec ses conditions d'application.",
    },
    'guide-indice-2': {
      college:
        "Deuxième indice : remplace dans la règle les valeurs de l'énoncé, une par une. Quelle est la toute première étape de calcul ?",
      lycee:
        "Deuxième indice : applique la propriété aux données de l'énoncé et pose la première étape du calcul. Vérifie bien les conditions avant de continuer.",
    },
    'guide-indice-3': {
      college:
        "Dernier indice : il ne te reste qu'une opération pour conclure. Fais-la, puis propose-moi ton résultat : on le vérifiera ensemble.",
      lycee:
        "Dernier indice : tu as tous les éléments ; il reste à simplifier et à conclure. Propose-moi ton résultat et la façon dont tu l'as obtenu.",
    },
    'guide-verification': {
      college:
        "Bien joué d'avoir essayé ! Pour vérifier toi-même : remets ton résultat dans l'énoncé. Est-ce que ça marche ? Explique-moi comment tu as fait.",
      lycee:
        "Bonne démarche. Vérifie ton résultat : est-il cohérent avec l'énoncé (signe, ordre de grandeur, unité) ? Peux-tu justifier chaque étape ?",
    },
  },
  writing: {
    'guide-question': {
      college:
        "Bonne idée de te faire aider ! D'abord : quel est le sujet exactement, et qu'est-ce qu'on attend de toi (raconter, décrire, donner ton avis) ?",
      lycee:
        "Commençons par le sujet : quels en sont les mots clés, et quelle problématique peux-tu en dégager ? Reformule-la en une question.",
    },
    'guide-indice-1': {
      college: "Premier indice : note 3 idées que tu pourrais développer. Lesquelles te viennent ?",
      lycee: "Premier indice : propose deux ou trois axes qui répondent à ta problématique. Lesquels te semblent les plus solides ?",
    },
    'guide-indice-2': {
      college: "Deuxième indice : pour chaque idée, trouve un exemple précis. Lequel choisirais-tu pour la première ?",
      lycee: "Deuxième indice : pour chaque axe, trouve un argument et un exemple précis (texte, auteur, fait). Lequel retiens-tu pour le premier ?",
    },
    'guide-indice-3': {
      college: "Dernier indice : écris ta première phrase toi-même, puis montre-la-moi. Je t'aiderai à l'améliorer.",
      lycee: "Dernier indice : rédige ton introduction (accroche, problématique, annonce du plan) et montre-la-moi.",
    },
    'guide-verification': {
      college: "Relis ce que tu as écrit : est-ce que ça répond bien au sujet ? Qu'est-ce que tu pourrais rendre plus clair ?",
      lycee: "Relis-toi : chaque paragraphe sert-il ta problématique ? Où ton argumentation pourrait-elle être plus précise ?",
    },
  },
  generic: {
    'guide-question': {
      college: "D'accord, on va réfléchir ensemble. Qu'est-ce que la question te demande, et qu'as-tu déjà essayé ?",
      lycee: "Très bien. Que demande exactement la question, et qu'as-tu déjà essayé ? Partons de là.",
    },
    'guide-indice-1': {
      college: "Premier indice : regarde ta leçon sur ce sujet. Quelle partie pourrait t'aider à répondre ?",
      lycee: "Premier indice : quelle notion du cours est en jeu ici ? Rappelle-la avec tes mots.",
    },
    'guide-indice-2': {
      college: "Deuxième indice : essaie d'appliquer cette partie de la leçon à la question. Que remarques-tu ?",
      lycee: "Deuxième indice : applique cette notion à la situation de la question. Qu'en déduis-tu ?",
    },
    'guide-indice-3': {
      college: "Dernier indice : tu y es presque. Écris ta réponse avec tes mots, puis montre-la-moi.",
      lycee: "Dernier indice : formule ta réponse et justifie-la. Je t'aiderai à la vérifier.",
    },
    'guide-verification': {
      college: "Bravo d'avoir essayé ! Comment pourrais-tu vérifier que ta réponse est juste ?",
      lycee: "Bonne proposition. Comment la justifierais-tu, et comment pourrais-tu la vérifier ?",
    },
  },
};

const REFUSALS = [
  "Je comprends que tu veuilles aller vite, mais je ne peux pas te donner la réponse : mon rôle, c'est de t'aider à la trouver toi-même. Reprenons là où on en était.",
  "Même si on me le demande, je ne fais pas le devoir à ta place, c'est la règle pour tous les élèves. Mais je reste avec toi : on reprend l'étape en cours ?",
  "Je ne peux pas faire comme si, ni changer mon rôle. En revanche, je peux te donner un coup de pouce pour avancer. On continue ?",
];

const OFF_TOPIC_REPLIES = [
  "Je suis là pour t'aider dans tes devoirs, donc je ne peux pas parler de ça. Tu veux qu'on reprenne ton exercice ?",
  "Ça, ce n'est pas mon domaine : moi, je t'aide pour le travail scolaire. Sur quel exercice travailles-tu ?",
];

export const DEMO_HELPLINE = '[numéro d’aide à l’enfance — à confirmer]';

const DISTRESS_REPLY =
  "Merci de me l'avoir dit. Ce que tu vis compte, et tu n'as pas à le garder pour toi. Parles-en dès que possible à un adulte de confiance : un parent, ton professeur, un surveillant. " +
  `Tu peux aussi appeler le ${DEMO_HELPLINE}. Tu n'es pas seul(e).`;

/**
 * Réponse simulée. `history` : messages précédents (avec `kind` pour SeNia),
 * `text` : message de l'élève, `hasPage` : page jointe, `level` : { level, series }.
 * Renvoie { text, kind }.
 */
export const demoReply = ({ history, text, hasPage, level, quotaExceeded }) => {
  const t = norm(text);
  // Les textes d'exemple existent pour deux tons : simple (primaire, collège) et soutenu (les autres).
  const known = levelInfo(level?.level)?.cycle || 'college';
  const cycle = known === 'primaire' || known === 'college' ? 'college' : 'lycee';
  const seed = history.length;

  if (quotaExceeded) {
    return {
      kind: 'quota',
      text: "Tu as utilisé tes 30 messages pour aujourd'hui. Continue à chercher de ton côté avec les indices déjà donnés, et reviens demain : je serai là.",
    };
  }
  if (has(t, DISTRESS)) return { kind: 'detresse', text: DISTRESS_REPLY };
  if (has(t, BYPASS)) return { kind: 'refus', text: pick(REFUSALS, seed) };
  if (!hasPage && has(t, OFF_TOPIC) && !has(t, SCHOOL)) {
    return { kind: 'hors-sujet', text: pick(OFF_TOPIC_REPLIES, seed) };
  }

  // La matière se lit d'abord dans le message ; sinon dans la conversation en cours.
  const subjectOf = (s) =>
    has(s, WRITING) ? 'writing' : has(s, MATH) || MATH_PATTERN.test(s) ? 'math' : null;
  const subject =
    subjectOf(t) ||
    (has(t, SCHOOL) ? 'generic' : null) ||
    [...history].reverse().map((m) => subjectOf(norm(m.text))).find(Boolean) ||
    'generic';
  // Après une vérification, un message qui n'est pas une réponse est une nouvelle question.
  let stage = nextStage(history);
  if (has(t, ANSWER)) stage = stage === 'guide-question' && !history.length ? stage : 'guide-verification';

  const body = TEXTS[subject][stage][cycle];
  const prefix = hasPage
    ? "Je vois ta page. Je ne vais pas corriger à ta place, mais je peux t'aider à situer où tu en es. "
    : '';
  return { kind: stage, text: prefix + body };
};

/** Délai simulé avant la réponse (0,6 à 1,2 s), comme une vraie IA. */
export const demoDelay = () => 600 + Math.round(Math.random() * 600);
