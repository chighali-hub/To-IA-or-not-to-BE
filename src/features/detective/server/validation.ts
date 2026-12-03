/**
 * Validation du corps de la requête POST /api/detective.
 *
 * Le serveur est sans état : le client lui renvoie l'historique complet.
 * Tout doit donc être revalidé ici — longueurs, rôles, nombre de tours — et
 * aucune entrée malformée ne doit pouvoir faire planter la route.
 */

import { MAX_MESSAGE_LENGTH, MAX_TRANSCRIPT_ENTRIES, MAX_TURNS } from "../config";
import { countVisitorAnswers } from "../turn-rules";
import type { BehaviorSignals, DetectiveRequest, RequestPhase, WireEntry } from "../types";

/** Résultat de validation : soit une valeur sûre, soit un motif de rejet. */
export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

const PHASES: readonly RequestPhase[] = ["intro", "turn", "verdict"];

/** Supprime les caractères de contrôle, qui n'ont rien à faire dans un message. */
function stripControlCharacters(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

/** Vrai si la valeur est un objet exploitable (et pas un tableau ni null). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ramène une valeur inconnue à un nombre fini borné, sinon `fallback`. */
function toBoundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalise les indices comportementaux reçus du client.
 * Ils sont purement indicatifs : on les borne agressivement plutôt que de
 * rejeter la requête, pour qu'un client bogué ne casse pas la partie.
 */
function normaliseBehavior(value: unknown): BehaviorSignals | undefined {
  if (!isRecord(value)) return undefined;
  return {
    pasteCount: Math.round(toBoundedNumber(value.pasteCount, 0, 999, 0)),
    pastedChars: Math.round(toBoundedNumber(value.pastedChars, 0, MAX_MESSAGE_LENGTH, 0)),
    pastedRatio: toBoundedNumber(value.pastedRatio, 0, 1, 0),
    typingMs: Math.round(toBoundedNumber(value.typingMs, 0, 3_600_000, 0)),
    charsPerSecond: toBoundedNumber(value.charsPerSecond, 0, 100_000, 0),
    keystrokes: Math.round(toBoundedNumber(value.keystrokes, 0, 100_000, 0)),
    corrections: Math.round(toBoundedNumber(value.corrections, 0, 100_000, 0)),
    superhumanSpeed: value.superhumanSpeed === true,
    finalLength: Math.round(toBoundedNumber(value.finalLength, 0, MAX_MESSAGE_LENGTH, 0)),
  };
}

/** Valide et nettoie une entrée de transcription. */
function parseEntry(value: unknown, index: number): ValidationResult<WireEntry> {
  if (!isRecord(value)) {
    return { ok: false, reason: `transcript[${index}] n'est pas un objet` };
  }

  const { role, text } = value;
  if (role !== "detective" && role !== "visitor") {
    return { ok: false, reason: `transcript[${index}].role invalide` };
  }
  if (typeof text !== "string") {
    return { ok: false, reason: `transcript[${index}].text n'est pas une chaîne` };
  }

  const cleaned = stripControlCharacters(text).trim();
  if (cleaned.length === 0) {
    return { ok: false, reason: `transcript[${index}].text est vide` };
  }
  if (cleaned.length > MAX_MESSAGE_LENGTH) {
    return {
      ok: false,
      reason: `transcript[${index}].text dépasse ${MAX_MESSAGE_LENGTH} caractères`,
    };
  }

  const entry: WireEntry = { role, text: cleaned };
  if (role === "visitor") {
    const behavior = normaliseBehavior(value.behavior);
    if (behavior) entry.behavior = behavior;
  }
  return { ok: true, value: entry };
}

/**
 * Valide intégralement le corps de la requête.
 *
 * @param body corps JSON déjà désérialisé (type inconnu)
 * @returns la requête nettoyée, ou le motif de rejet (réponse 400)
 */
export function validateRequest(body: unknown): ValidationResult<DetectiveRequest> {
  if (!isRecord(body)) {
    return { ok: false, reason: "le corps de la requête doit être un objet JSON" };
  }

  const phase = body.phase;
  if (typeof phase !== "string" || !PHASES.includes(phase as RequestPhase)) {
    return { ok: false, reason: "champ « phase » invalide" };
  }

  const rawTranscript = body.transcript;
  if (!Array.isArray(rawTranscript)) {
    return { ok: false, reason: "champ « transcript » manquant ou invalide" };
  }
  if (rawTranscript.length > MAX_TRANSCRIPT_ENTRIES) {
    return { ok: false, reason: "transcription trop longue" };
  }

  const transcript: WireEntry[] = [];
  for (let index = 0; index < rawTranscript.length; index += 1) {
    const parsed = parseEntry(rawTranscript[index], index);
    if (!parsed.ok) return parsed;
    transcript.push(parsed.value);
  }

  const answers = countVisitorAnswers(transcript);
  if (answers > MAX_TURNS) {
    return { ok: false, reason: `plus de ${MAX_TURNS} réponses du visiteur` };
  }

  // Cohérence entre la phase annoncée et l'historique fourni.
  if (phase === "intro" && transcript.length > 0) {
    return { ok: false, reason: "la phase « intro » n'accepte aucun historique" };
  }
  if (phase === "turn" && transcript[transcript.length - 1]?.role !== "visitor") {
    return { ok: false, reason: "la phase « turn » doit finir sur une réponse du visiteur" };
  }
  if (phase === "verdict" && answers === 0) {
    return { ok: false, reason: "impossible de conclure sans aucune réponse" };
  }

  return { ok: true, value: { phase: phase as RequestPhase, transcript } };
}
