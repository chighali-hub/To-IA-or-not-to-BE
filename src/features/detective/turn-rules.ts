/**
 * Bornes de la partie — logique pure, partagée client / serveur.
 *
 * C'est le CODE qui fait respecter les règles du défi (5 à 8 réponses),
 * jamais le LLM : celui-ci peut seulement *proposer* de conclure.
 */

import { MAX_TURNS, MIN_TURNS } from "./config";
import type { WireEntry } from "./types";

/** Nombre de réponses déjà fournies par le visiteur. */
export function countVisitorAnswers(transcript: readonly WireEntry[]): number {
  return transcript.filter((entry) => entry.role === "visitor").length;
}

/**
 * Le détective a-t-il le DROIT de conclure maintenant ?
 * Il lui faut au moins MIN_TURNS réponses et sa propre conviction.
 */
export function canConclude(answersGiven: number, readyForVerdict: boolean): boolean {
  return answersGiven >= MIN_TURNS && readyForVerdict;
}

/** La conclusion est-elle FORCÉE ? Vrai dès que le plafond est atteint. */
export function mustConclude(answersGiven: number): boolean {
  return answersGiven >= MAX_TURNS;
}

/** Faut-il passer au verdict après cette réponse ? */
export function shouldConclude(answersGiven: number, readyForVerdict: boolean): boolean {
  return mustConclude(answersGiven) || canConclude(answersGiven, readyForVerdict);
}

/**
 * Le visiteur peut-il encore envoyer une réponse ?
 * Faux une fois le plafond atteint : le panneau bascule alors sur le verdict.
 */
export function canStillAnswer(answersGiven: number): boolean {
  return answersGiven < MAX_TURNS;
}
