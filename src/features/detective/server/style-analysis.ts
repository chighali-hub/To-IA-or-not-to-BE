/**
 * Heuristiques stylistiques — fonctions pures, exécutées côté serveur.
 *
 * On ne fait jamais confiance au client pour ces indices : ils sont
 * recalculés ici à partir du seul texte des réponses du visiteur.
 *
 * Principe : chaque détecteur ajoute (marqueur « machine ») ou retranche
 * (marqueur « humain ») des points à un score de base. Le résultat est une
 * présomption lisible, jamais une certitude — c'est le LLM qui tranche.
 */

import { STYLE_THRESHOLDS } from "../config";
import type { StyleAnalysis, StyleClue } from "../types";

/** Score de départ : une réponse neutre penche légèrement « humain ». */
const BASE_SCORE = 20;

/** Tournures très typiques d'un texte rédigé par une IA en français. */
const AI_FORMULAS: readonly RegExp[] = [
  /\ben tant qu(?:e|')\s*(?:ia|intelligence artificielle|assistant|modèle)\b/i,
  /\bil est important de (?:noter|souligner|rappeler|comprendre)\b/i,
  /\bil (?:convient|importe) de (?:noter|souligner|rappeler)\b/i,
  /\bil est essentiel de\b/i,
  /\bil est à noter que\b/i,
  // Pas de `\b` final : la limite de mot ASCII ne se déclenche pas après « à ».
  /\bn(?:'|’)hésitez pas\b/i,
  /\ben conclusion\b/i,
  /\b(?:en résumé|pour résumer|en somme)\b/i,
  /\bvoici (?:quelques|plusieurs|les principales?)\b/i,
  /\bil existe (?:plusieurs|différent(?:s|es))\b/i,
  /\bj(?:'|’)espère que (?:cela|ces informations)\b/i,
  /\bsi vous avez d(?:'|’)autres questions\b/i,
  /\bje n(?:'|’)ai pas (?:de corps|d(?:'|’)expériences? personnelles?|de ressenti)\b/i,
  /\bchaque (?:personne|individu) est (?:différent|unique)\b/i,
  /\bcela dépend (?:de plusieurs facteurs|du contexte)\b/i,
];

/** Connecteurs logiques soutenus, rares à l'oral spontané. */
const FORMAL_CONNECTORS: readonly RegExp[] = [
  /\bcependant\b/i,
  /\bnéanmoins\b/i,
  /\btoutefois\b/i,
  /\bpar ailleurs\b/i,
  /\ben revanche\b/i,
  /\bde surcroît\b/i,
  /\bainsi que\b/i,
  /\ben outre\b/i,
];

/** Marqueurs d'énumération scolaire / rédigée. */
const ENUMERATION_MARKERS: readonly RegExp[] = [
  /\bpremièrement\b/i,
  /\bdeuxièmement\b/i,
  /\btroisièmement\b/i,
  /\bd(?:'|’)une part\b/i,
  /\bd(?:'|’)autre part\b/i,
  /\benfin, il\b/i,
];

/** Abréviations, argot et oralité : très difficiles à imiter proprement. */
const HUMAN_SLANG: readonly RegExp[] = [
  /\b(?:jsp|jpp|mdr|ptdr|lol|tkt|bcp|pcq|pq|qd|tjrs|dsl|slt|cc|wsh|bref)\b/i,
  /\b(?:ouais|nan|bah|ben|euh|heu|hein|genre|grave|chelou|truc|machin|zarb)\b/i,
  /\b(?:du coup|en vrai|c(?:'|’)est clair|je sais pas|j(?:'|’)avoue|carrément)\b/i,
];

/** Élisions orales : « j'sais », « t'as », « y'a »… */
const ORAL_ELISIONS: readonly RegExp[] = [
  /\bj(?:'|’)(?:sais|suis|veux|pense)\b/i,
  /\bt(?:'|’)(?:as|es|sais|vois)\b/i,
  /\by(?:'|’)a\b/i,
  /\bch(?:'|’)?ais pas\b/i,
  /\bfaut\s+(?:pas|que|le)\b/i,
];

/** Emoji et pictogrammes. */
const EMOJI = /\p{Extended_Pictographic}/u;

/** Puces et listes numérotées en début de ligne. */
const BULLET_LINE = /^\s*(?:[-*•–]|\d+[.)])\s+\S/;

/** Titres markdown ou gras markdown. */
const MARKDOWN_STRUCTURE = /(?:^\s*#{1,6}\s+\S)|(?:\*\*[^*\n]+\*\*)/m;

/** Compte les motifs d'une liste qui apparaissent au moins une fois. */
function countMatches(text: string, patterns: readonly RegExp[]): number {
  return patterns.reduce((total, pattern) => total + (pattern.test(text) ? 1 : 0), 0);
}

/** Découpe le texte en phrases non vides. */
function splitSentences(text: string): string[] {
  return text
    .split(/[.!?…]+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/** Moyenne arithmétique d'une série non vide. */
function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Écart-type d'une série non vide. */
function standardDeviation(values: number[]): number {
  const average = mean(values);
  const variance = mean(values.map((value) => (value - average) ** 2));
  return Math.sqrt(variance);
}

/**
 * Détecte des phrases longues ET de longueurs très régulières : une IA produit
 * un rythme uniforme là où un humain alterne phrases courtes et longues.
 */
function hasUniformLongSentences(sentences: string[]): boolean {
  if (sentences.length < 3) return false;
  const lengths = sentences.map((sentence) => sentence.length);
  const average = mean(lengths);
  if (average < 80) return false;
  // Coefficient de variation faible = rythme mécanique.
  return standardDeviation(lengths) / average < 0.4;
}

/**
 * Ponctuation et majuscules irréprochables : chaque phrase commence par une
 * majuscule et le texte se termine par une ponctuation forte.
 */
function hasPerfectTypography(text: string, sentences: string[]): boolean {
  if (sentences.length < 2) return false;
  const everySentenceCapitalised = sentences.every((sentence) => {
    const first = sentence[0];
    return first !== undefined && first === first.toLocaleUpperCase("fr-FR");
  });
  return everySentenceCapitalised && /[.!?…]\s*$/.test(text.trim());
}

/** Ajoute un indice à la liste si la condition est remplie. */
function pushClue(
  clues: StyleClue[],
  condition: boolean,
  clue: StyleClue,
): void {
  if (condition) clues.push(clue);
}

/**
 * Analyse stylistique d'une réponse du visiteur.
 *
 * @returns un score 0-100 (0 = très humain, 100 = très « machine ») et la
 *          liste des indices retenus, triée par importance.
 */
export function analyseStyle(rawText: string): StyleAnalysis {
  const text = rawText.trim();
  const clues: StyleClue[] = [];

  if (text.length === 0) {
    return { score: 0, clues: [] };
  }

  const sentences = splitSentences(text);
  const lines = text.split("\n");
  const bulletLines = lines.filter((line) => BULLET_LINE.test(line)).length;

  // ---- Marqueurs « machine » -------------------------------------------
  pushClue(clues, bulletLines >= 2, {
    code: "bullets",
    label: `réponse en liste à puces (${bulletLines} éléments)`,
    weight: 20,
  });

  pushClue(clues, MARKDOWN_STRUCTURE.test(text), {
    code: "markdown",
    label: "mise en forme markdown (titres ou gras)",
    weight: 16,
  });

  pushClue(clues, text.includes("—"), {
    code: "em_dash",
    label: "tiret cadratin « — », quasi introuvable au clavier",
    weight: 12,
  });

  pushClue(clues, hasUniformLongSentences(sentences), {
    code: "uniform_sentences",
    label: "phrases longues et toutes de la même longueur",
    weight: 16,
  });

  pushClue(clues, hasPerfectTypography(text, sentences), {
    code: "perfect_typography",
    label: "ponctuation et majuscules parfaites",
    weight: 11,
  });

  const formulaHits = countMatches(text, AI_FORMULAS);
  pushClue(clues, formulaHits > 0, {
    code: "ai_formula",
    label:
      formulaHits > 1
        ? `${formulaHits} tournures typiques d'IA`
        : "tournure typique d'IA",
    // Le marqueur le plus fiable de la liste : trois tournures suffisent
    // à franchir le seuil « machine ».
    weight: Math.min(3, formulaHits) * 12,
  });

  const connectorHits = countMatches(text, FORMAL_CONNECTORS);
  pushClue(clues, connectorHits >= 2, {
    code: "formal_connectors",
    label: `${connectorHits} connecteurs logiques soutenus`,
    weight: 12,
  });

  pushClue(clues, countMatches(text, ENUMERATION_MARKERS) >= 1, {
    code: "enumeration",
    label: "énumération rédigée (« d'une part… »)",
    weight: 11,
  });

  pushClue(clues, text.length > 700, {
    code: "very_verbose",
    label: `réponse très longue (${text.length} caractères)`,
    weight: 18,
  });
  pushClue(clues, text.length > 380 && text.length <= 700, {
    code: "verbose",
    label: `réponse longue pour une question simple (${text.length} caractères)`,
    weight: 12,
  });

  // ---- Marqueurs « humain » --------------------------------------------
  pushClue(clues, EMOJI.test(text), {
    code: "emoji",
    label: "emoji",
    weight: -16,
  });

  pushClue(clues, countMatches(text, HUMAN_SLANG) >= 1, {
    code: "slang",
    label: "argot ou abréviations",
    weight: -18,
  });

  pushClue(clues, countMatches(text, ORAL_ELISIONS) >= 1, {
    code: "oral",
    label: "élisions orales (« j'sais », « y'a »)",
    weight: -14,
  });

  pushClue(clues, /([a-zà-ÿ])\1{2,}/i.test(text), {
    code: "stretched_letters",
    label: "lettres étirées (« ouiii », « ahah »)",
    weight: -13,
  });

  pushClue(clues, /[!?]{2,}|\.{3,}/.test(text), {
    code: "loose_punctuation",
    label: "ponctuation expressive (« !! », « … »)",
    weight: -9,
  });

  const firstChar = text[0] ?? "";
  pushClue(
    clues,
    /\p{Ll}/u.test(firstChar),
    {
      code: "lowercase_start",
      label: "commence en minuscule",
      weight: -11,
    },
  );

  pushClue(clues, sentences.length >= 1 && !/[.!?…]\s*$/.test(text) && text.length < 90, {
    code: "no_final_punctuation",
    label: "réponse courte sans ponctuation finale",
    weight: -10,
  });

  // ---- Agrégation -------------------------------------------------------
  const total = clues.reduce((sum, clue) => sum + clue.weight, 0);
  const score = Math.max(0, Math.min(100, Math.round(BASE_SCORE + total)));

  clues.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

  return { score, clues };
}

/** Résultat de la comparaison des styles d'une réponse à l'autre. */
export interface StyleDrift {
  /** Écart entre le score le plus bas et le plus haut. */
  delta: number;
  /**
   * Vrai si le visiteur alterne nettement réponses « naturelles » et réponses
   * « machine » : signature du verdict HUMAIN_TRICHEUR.
   */
  alternating: boolean;
}

/**
 * Compare les scores stylistiques successifs d'un même visiteur.
 * Un écart important entre des réponses très humaines et des réponses très
 * « propres » trahit un humain qui délègue certaines réponses à une IA.
 */
export function computeStyleDrift(scores: number[]): StyleDrift {
  if (scores.length < 2) {
    return { delta: 0, alternating: false };
  }
  const delta = Math.max(...scores) - Math.min(...scores);
  const hasMachineLike = scores.some((score) => score >= STYLE_THRESHOLDS.suspicious);
  const hasHumanLike = scores.some((score) => score < STYLE_THRESHOLDS.suspicious);
  return {
    delta,
    alternating: delta >= STYLE_THRESHOLDS.driftDelta && hasMachineLike && hasHumanLike,
  };
}

/** Qualifie un score en une étiquette lisible, réutilisée dans le prompt. */
export function describeStyleScore(score: number): string {
  if (score >= STYLE_THRESHOLDS.machine) return "très structuré, allure machine";
  if (score >= STYLE_THRESHOLDS.suspicious) return "propre, un peu trop lisse";
  return "naturel, allure humaine";
}
