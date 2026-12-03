/**
 * Surface publique du module « L'Inspecteur ».
 *
 * C'est le SEUL point d'entrée que le projet hôte doit importer :
 *
 *   import { DetectiveLauncher } from "@/features/detective";
 *
 * Rien d'autre n'a besoin d'être connu de l'extérieur. Aucun export de ce
 * fichier ne touche au code serveur : le prompt, la clé API et l'analyse
 * stylistique restent confinés dans `server/`, importés par la seule route.
 */

export { default as DetectiveLauncher } from "./components/DetectiveLauncher";
export type { DetectiveLauncherProps } from "./components/DetectiveLauncher";

export { MAX_TURNS, MIN_TURNS, MAX_MESSAGE_LENGTH, DEFAULT_Z_INDEX } from "./config";

export type {
  BehaviorSignals,
  ChatMessage,
  DetectiveRequest,
  DetectiveResponse,
  EvidenceChip,
  GamePhase,
  StyleAnalysis,
  StyleClue,
  Verdict,
  VerdictKind,
} from "./types";
