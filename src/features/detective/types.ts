/**
 * Types partagés entre le client et le serveur du module « L'Inspecteur ».
 *
 * Ce fichier ne doit contenir QUE des types et des constantes de type :
 * il est importé aussi bien par des composants client que par la route API.
 */

/** Auteur d'un message de l'interrogatoire. */
export type Role = "detective" | "visitor";

/** Les trois verdicts possibles rendus par l'Inspecteur. */
export type VerdictKind = "HUMAIN" | "IA" | "HUMAIN_TRICHEUR";

/** Étapes de la machine à états de la partie, côté client. */
export type GamePhase =
  | "idle"
  | "intro"
  | "playing"
  | "awaiting"
  | "verdict"
  | "error"
  | "quit";

/**
 * Indices comportementaux mesurés dans le navigateur pendant la frappe.
 * Ce sont des *présomptions* : le client peut mentir, le serveur ne leur
 * accorde donc qu'une valeur indicative (jamais une preuve décisive seule).
 */
export interface BehaviorSignals {
  /** Nombre d'événements « coller » pendant la rédaction. */
  pasteCount: number;
  /** Nombre de caractères issus d'un collage. */
  pastedChars: number;
  /** Part du texte final provenant d'un collage, entre 0 et 1. */
  pastedRatio: number;
  /** Millisecondes entre la première frappe et l'envoi. */
  typingMs: number;
  /** Caractères par seconde sur l'ensemble de la rédaction. */
  charsPerSecond: number;
  /** Nombre de touches de caractère effectivement pressées. */
  keystrokes: number;
  /** Nombre de corrections (Backspace / Delete). */
  corrections: number;
  /** Vrai si la vitesse dépasse ce qu'un humain peut taper. */
  superhumanSpeed: boolean;
  /** Longueur du texte envoyé. */
  finalLength: number;
}

/** Un indice stylistique isolé, calculé côté serveur. */
export interface StyleClue {
  /** Identifiant stable, utile pour les tests. */
  code: string;
  /** Formulation lisible, affichable telle quelle. */
  label: string;
  /** Contribution au score : positive = « machine », négative = « humain ». */
  weight: number;
}

/** Résultat complet de l'analyse stylistique d'une réponse. */
export interface StyleAnalysis {
  /** Score heuristique 0-100 : 0 = très humain, 100 = très « machine ». */
  score: number;
  /** Indices retenus, triés par poids absolu décroissant. */
  clues: StyleClue[];
}

/** Gravité visuelle d'une puce d'indice. */
export type EvidenceTone = "neutral" | "warn" | "alert";

/** Puce d'indice affichée sous une réponse du visiteur. */
export interface EvidenceChip {
  /** Emoji d'illustration. */
  icon: string;
  /** Texte court affiché dans la puce. */
  label: string;
  /** Explication complète, montrée en infobulle. */
  title: string;
  tone: EvidenceTone;
}

/** Entrée de transcription telle qu'elle circule sur le réseau. */
export interface WireEntry {
  role: Role;
  text: string;
  /** Présent uniquement pour les réponses du visiteur. */
  behavior?: BehaviorSignals;
}

/** Message tel qu'il est affiché dans le panneau de chat. */
export interface ChatMessage extends WireEntry {
  id: string;
  /** Indices affichés sous le message (réponses du visiteur uniquement). */
  evidence?: EvidenceChip[];
}

/** Ce que le client demande à la route API. */
export type RequestPhase = "intro" | "turn" | "verdict";

/** Corps de la requête POST /api/detective. */
export interface DetectiveRequest {
  phase: RequestPhase;
  /** Historique complet : le serveur est sans état. */
  transcript: WireEntry[];
}

/** Verdict final argumenté. */
export interface Verdict {
  verdict: VerdictKind;
  /** Confiance en pourcentage, 0-100. */
  confidence: number;
  /** Titre percutant du verdict. */
  headline: string;
  /** 3 à 5 arguments, chacun appuyé sur une réponse ou un indice. */
  arguments: string[];
  /** Indices (base 1) des réponses du visiteur jugées « machine ». */
  suspectAnswers: number[];
  /** Réplique de sortie de l'Inspecteur. */
  closingLine: string;
}

/** Réponse de l'API pour un tour de jeu. */
export interface TurnResponse {
  kind: "reply";
  /** Réplique de l'Inspecteur. */
  reply: string;
  /** Niveau de soupçon 0-100 après cette réponse. */
  suspicion: number;
  /** Le détective s'estime prêt à conclure (le code garde le dernier mot). */
  readyForVerdict: boolean;
  /** Indices calculés pour la dernière réponse du visiteur, s'il y en a une. */
  evidence: EvidenceChip[];
  /** Nombre de réponses déjà fournies par le visiteur. */
  answersGiven: number;
  /** Vrai si le prochain appel doit être une demande de verdict. */
  mustConclude: boolean;
}

/** Réponse de l'API pour la conclusion. */
export interface VerdictResponse {
  kind: "verdict";
  verdict: Verdict;
}

/** Réponse d'erreur normalisée (jamais de détail technique). */
export interface ErrorResponse {
  kind: "error";
  /** Message « en personnage », affichable tel quel. */
  message: string;
  /** Code court pour différencier les cas côté client. */
  code: "bad_request" | "rate_limited" | "upstream" | "config";
}

/** Union des réponses possibles de /api/detective. */
export type DetectiveResponse = TurnResponse | VerdictResponse | ErrorResponse;
