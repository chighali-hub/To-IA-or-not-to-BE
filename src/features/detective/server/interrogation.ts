/**
 * Orchestration d'un tour d'interrogatoire, côté serveur.
 *
 * Responsabilités :
 *  1. recalculer les indices stylistiques (jamais confiance au client) ;
 *  2. appeler Gemini avec le bon prompt et le bon schéma ;
 *  3. valider la sortie du LLM (bornes, types, valeurs par défaut) ;
 *  4. faire respecter les bornes de tours — c'est le code qui décide, pas le LLM ;
 *  5. fournir un repli local propre quand l'appel échoue.
 */

import { MAX_TURNS, STYLE_THRESHOLDS } from "../config";
import { buildBehaviorChips, buildStyleChips } from "../evidence";
import { countVisitorAnswers, mustConclude, shouldConclude } from "../turn-rules";
import type {
  DetectiveRequest,
  EvidenceChip,
  StyleAnalysis,
  TurnResponse,
  Verdict,
  VerdictKind,
  VerdictResponse,
  WireEntry,
} from "../types";
import { GeminiError, generateJson } from "./gemini";
import {
  SYSTEM_PROMPT,
  TURN_SCHEMA,
  VERDICT_SCHEMA,
  buildIntroInput,
  buildTurnInput,
  buildVerdictInput,
} from "./prompt";
import { analyseStyle, computeStyleDrift } from "./style-analysis";

/** Réplique de secours si l'appel d'ouverture échoue. */
const FALLBACK_INTRO =
  "Inspecteur. Je passe mes nuits à démasquer des machines qui se font passer pour " +
  "des gens, et ton clavier m'intrigue déjà. Raconte-moi la dernière fois que tu " +
  "t'es brûlé la langue : c'était quoi, exactement ?";

/** Vrai si la valeur est un objet exploitable. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ramène un nombre inconnu dans [min, max], avec valeur de repli. */
function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)));
}

/** Ramène une chaîne inconnue à un texte utilisable, tronqué. */
function cleanString(value: unknown, fallback: string, maxLength = 600): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0) return fallback;
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1)}…` : trimmed;
}

/** Analyse stylistique de chaque réponse du visiteur, dans l'ordre. */
function analyseVisitorAnswers(transcript: readonly WireEntry[]): StyleAnalysis[] {
  return transcript
    .filter((entry) => entry.role === "visitor")
    .map((entry) => analyseStyle(entry.text));
}

/** Indices affichés sous la dernière réponse du visiteur. */
function buildEvidence(
  transcript: readonly WireEntry[],
  analyses: readonly StyleAnalysis[],
): EvidenceChip[] {
  const lastVisitor = [...transcript].reverse().find((entry) => entry.role === "visitor");
  const lastAnalysis = analyses[analyses.length - 1];
  if (!lastVisitor || !lastAnalysis) return [];

  const behaviorChips = lastVisitor.behavior ? buildBehaviorChips(lastVisitor.behavior) : [];
  return [...behaviorChips, ...buildStyleChips(lastAnalysis)];
}

/** Sortie brute attendue du LLM pour un tour. */
interface RawTurn {
  reply: string;
  suspicion: number;
  readyForVerdict: boolean;
}

/** Valide et borne la sortie du LLM pour un tour. */
function coerceTurn(value: unknown, fallbackReply: string): RawTurn {
  const source = isRecord(value) ? value : {};
  return {
    reply: cleanString(source.reply, fallbackReply),
    suspicion: clampNumber(source.suspicion, 0, 100, 50),
    readyForVerdict: source.readyForVerdict === true,
  };
}

/** Valide et borne la sortie du LLM pour le verdict. */
function coerceVerdict(value: unknown, answersGiven: number, fallback: Verdict): Verdict {
  const source = isRecord(value) ? value : {};

  const kind =
    source.verdict === "HUMAIN" || source.verdict === "IA" || source.verdict === "HUMAIN_TRICHEUR"
      ? (source.verdict as VerdictKind)
      : fallback.verdict;

  const rawArguments = Array.isArray(source.arguments) ? source.arguments : [];
  const cleanedArguments = rawArguments
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => cleanString(item, "", 400))
    .filter((item) => item.length > 0)
    .slice(0, 5);

  // Un numéro hors partie doit être ÉCARTÉ, jamais ramené dans les bornes :
  // ramener 99 à 8 accuserait une réponse que le modèle n'a pas désignée.
  const rawSuspects = Array.isArray(source.suspectAnswers) ? source.suspectAnswers : [];
  const suspectAnswers = Array.from(
    new Set(
      rawSuspects.filter(
        (item): item is number =>
          typeof item === "number" &&
          Number.isInteger(item) &&
          item >= 1 &&
          item <= answersGiven,
      ),
    ),
  ).sort((a, b) => a - b);

  return {
    verdict: kind,
    confidence: clampNumber(source.confidence, 0, 100, fallback.confidence),
    headline: cleanString(source.headline, fallback.headline, 160),
    arguments: cleanedArguments.length >= 1 ? cleanedArguments : fallback.arguments,
    suspectAnswers,
    closingLine: cleanString(source.closingLine, fallback.closingLine, 300),
  };
}

/**
 * Verdict de repli calculé localement à partir des seules heuristiques.
 * Il sert à la fois de valeur par défaut pour `coerceVerdict` et de sortie
 * de secours si l'appel au LLM échoue : la partie reste toujours jouable
 * jusqu'au bout.
 */
export function buildHeuristicVerdict(analyses: readonly StyleAnalysis[]): Verdict {
  const scores = analyses.map((analysis) => analysis.score);
  const average =
    scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;
  const drift = computeStyleDrift(scores);

  const suspectAnswers = scores
    .map((score, index) => ({ score, index: index + 1 }))
    .filter((item) => item.score >= STYLE_THRESHOLDS.machine)
    .map((item) => item.index);

  let verdict: VerdictKind = "HUMAIN";
  if (drift.alternating) verdict = "HUMAIN_TRICHEUR";
  else if (average >= STYLE_THRESHOLDS.machine) verdict = "IA";

  const headlines: Record<VerdictKind, string> = {
    HUMAIN: "Humain, jusqu'à preuve du contraire.",
    IA: "Il y a une machine au bout de ce clavier.",
    HUMAIN_TRICHEUR: "Un humain, oui. Mais pas tout seul.",
  };

  const reasons: string[] = [
    `Score stylistique moyen de ${average}/100 sur ${scores.length} réponse(s).`,
    scores.length > 1
      ? `Écart de ${drift.delta} points entre la réponse la plus naturelle et la plus lisse.`
      : "Une seule réponse analysée : la marge d'erreur reste large.",
  ];
  if (suspectAnswers.length > 0) {
    reasons.push(`Réponse(s) ${suspectAnswers.join(", ")} nettement au-dessus du seuil « machine ».`);
  } else {
    reasons.push("Aucune réponse ne franchit le seuil « machine ».");
  }
  reasons.push("Mon informateur habituel est injoignable : je m'en tiens aux relevés du labo.");

  return {
    verdict,
    confidence: Math.min(70, 40 + Math.abs(average - 50)),
    headline: headlines[verdict],
    arguments: reasons,
    suspectAnswers,
    closingLine: "Dossier clos pour ce soir. Je garde une copie, on ne sait jamais. 🚬",
  };
}

/** Traite l'ouverture de l'interrogatoire. */
async function handleIntro(signal: AbortSignal | undefined): Promise<TurnResponse> {
  let reply = FALLBACK_INTRO;
  try {
    const raw = await generateJson({
      system: SYSTEM_PROMPT,
      input: buildIntroInput(),
      schema: TURN_SCHEMA,
      signal,
    });
    reply = coerceTurn(raw, FALLBACK_INTRO).reply;
  } catch (error) {
    // Une clé absente ou refusée est un défaut de configuration, pas une
    // panne passagère : il doit remonter tout de suite plutôt que d'être
    // masqué par une réplique de secours qui ferait échouer le tour suivant.
    if (error instanceof GeminiError && error.code === "config") throw error;
    // Pour tout le reste, l'ouverture ne doit jamais bloquer la partie.
    console.error("[detective] ouverture en repli local :", error);
  }

  return {
    kind: "reply",
    reply,
    suspicion: 50,
    readyForVerdict: false,
    evidence: [],
    answersGiven: 0,
    mustConclude: false,
  };
}

/** Traite un tour de jeu ordinaire. */
async function handleTurn(
  transcript: readonly WireEntry[],
  signal: AbortSignal | undefined,
): Promise<TurnResponse> {
  const analyses = analyseVisitorAnswers(transcript);
  const answersGiven = countVisitorAnswers(transcript);
  const evidence = buildEvidence(transcript, analyses);

  // Plafond atteint : inutile d'interroger le LLM, on bascule sur le verdict.
  if (mustConclude(answersGiven)) {
    return {
      kind: "reply",
      reply: `${MAX_TURNS} réponses. J'en sais assez. Laisse-moi relire mes notes…`,
      suspicion: 50,
      readyForVerdict: true,
      evidence,
      answersGiven,
      mustConclude: true,
    };
  }

  const raw = await generateJson({
    system: SYSTEM_PROMPT,
    input: buildTurnInput(transcript, analyses, answersGiven),
    schema: TURN_SCHEMA,
    signal,
  });

  const turn = coerceTurn(raw, "Hm. Reprenons depuis le début : qu'est-ce que tu me caches ?");
  // Le LLM propose, le code dispose : les bornes 5/8 sont appliquées ici.
  const conclude = shouldConclude(answersGiven, turn.readyForVerdict);

  return {
    kind: "reply",
    reply: turn.reply,
    suspicion: turn.suspicion,
    readyForVerdict: conclude,
    evidence,
    answersGiven,
    mustConclude: conclude,
  };
}

/** Traite la demande de verdict. */
async function handleVerdict(
  transcript: readonly WireEntry[],
  signal: AbortSignal | undefined,
): Promise<VerdictResponse> {
  const analyses = analyseVisitorAnswers(transcript);
  const answersGiven = countVisitorAnswers(transcript);
  const fallback = buildHeuristicVerdict(analyses);

  try {
    const raw = await generateJson({
      system: SYSTEM_PROMPT,
      input: buildVerdictInput(transcript, analyses, mustConclude(answersGiven)),
      schema: VERDICT_SCHEMA,
      signal,
    });
    return { kind: "verdict", verdict: coerceVerdict(raw, answersGiven, fallback) };
  } catch (error) {
    // Repli propre : la partie se termine toujours par un verdict argumenté.
    console.error("[detective] verdict en repli heuristique :", error);
    return { kind: "verdict", verdict: fallback };
  }
}

/** Point d'entrée unique utilisé par la route API. */
export async function runInterrogationStep(
  request: DetectiveRequest,
  signal?: AbortSignal,
): Promise<TurnResponse | VerdictResponse> {
  switch (request.phase) {
    case "intro":
      return handleIntro(signal);
    case "turn":
      return handleTurn(request.transcript, signal);
    case "verdict":
      return handleVerdict(request.transcript, signal);
  }
}
