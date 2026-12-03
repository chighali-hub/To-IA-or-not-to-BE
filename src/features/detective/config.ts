/**
 * Constantes de configuration du module « L'Inspecteur ».
 *
 * Tout ce qui est réglable (bornes de la partie, limites de sécurité, seuils
 * des heuristiques) est centralisé ici pour rester facile à ajuster lors de
 * l'intégration dans le projet principal.
 */

/** Nombre minimum de réponses du visiteur avant de pouvoir conclure. */
export const MIN_TURNS = 5;

/** Nombre maximum de réponses : la conclusion est forcée à ce palier. */
export const MAX_TURNS = 8;

/** Longueur maximale acceptée pour un message, en caractères. */
export const MAX_MESSAGE_LENGTH = 1000;

/**
 * Nombre maximum d'entrées dans la transcription envoyée au serveur.
 * Au pire : MAX_TURNS réponses + MAX_TURNS répliques + la question d'ouverture.
 */
export const MAX_TRANSCRIPT_ENTRIES = MAX_TURNS * 2 + 2;

/** Délai maximum accordé à l'appel Gemini, en millisecondes. */
export const GEMINI_TIMEOUT_MS = 20_000;

/** Limitation de débit en mémoire, par adresse IP. */
export const RATE_LIMIT = {
  /** Fenêtre glissante, en millisecondes. */
  windowMs: 60_000,
  /** Nombre maximum de requêtes par fenêtre. */
  maxRequests: 20,
} as const;

/**
 * Seuils des indices comportementaux.
 * `superhumanCps` : au-delà, aucun humain ne tape « à la main ».
 * Référence du sujet : 200 mots en 3 s ≈ 400 caractères/s ; on reste très
 * en dessous pour attraper aussi les collages fractionnés, tout en laissant
 * passer les dactylographes rapides (un très bon frappeur plafonne vers 15 c/s).
 */
export const BEHAVIOR_THRESHOLDS = {
  /** Caractères par seconde au-delà desquels on crie au robot. */
  superhumanCps: 25,
  /** Durée minimale de frappe pour que la vitesse soit significative (ms). */
  minTypingMs: 400,
  /** Longueur minimale pour que la vitesse soit significative. */
  minLengthForSpeed: 40,
  /** Part de texte collé à partir de laquelle on le signale. */
  pastedRatioAlert: 0.5,
} as const;

/** Seuils du score stylistique (0-100). */
export const STYLE_THRESHOLDS = {
  /** Au-delà : style franchement « machine ». */
  machine: 65,
  /** Au-delà : style suspect, trop propre. */
  suspicious: 40,
  /**
   * Écart de score entre réponses à partir duquel on soupçonne une alternance
   * humain / IA, c'est-à-dire le verdict HUMAIN_TRICHEUR.
   */
  driftDelta: 35,
} as const;

/** Valeur par défaut du `z-index` du bouton flottant et du panneau. */
export const DEFAULT_Z_INDEX = 2147483000;

/** Modèle Gemini utilisé par défaut si `GEMINI_MODEL` n'est pas défini. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
