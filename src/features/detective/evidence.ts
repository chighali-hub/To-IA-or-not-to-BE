/**
 * Construction des puces d'indices affichées sous les réponses du visiteur.
 *
 * Fichier volontairement « neutre » : fonctions pures, aucun secret, aucun
 * accès réseau. Il est donc partagé par le client (affichage immédiat des
 * indices comportementaux) et par le serveur (réponse consolidée).
 */

import { BEHAVIOR_THRESHOLDS, STYLE_THRESHOLDS } from "./config";
import type { BehaviorSignals, EvidenceChip, StyleAnalysis } from "./types";

/** Formate une durée en secondes avec une décimale. */
function formatSeconds(ms: number): string {
  return (ms / 1000).toFixed(1).replace(".", ",");
}

/**
 * Puces issues des mesures faites dans le navigateur (collage, vitesse,
 * corrections). Ce sont des indices, pas des preuves : le client pourrait
 * les falsifier, on les présente donc comme des observations.
 */
export function buildBehaviorChips(behavior: BehaviorSignals): EvidenceChip[] {
  const chips: EvidenceChip[] = [];

  if (behavior.pasteCount > 0) {
    const percent = Math.round(behavior.pastedRatio * 100);
    chips.push({
      icon: "📋",
      label: percent >= 10 ? `collé (${percent} %)` : "collé",
      title:
        `${behavior.pasteCount} collage(s) détecté(s), soit ${percent} % du texte envoyé. ` +
        "Coller une réponse entière est le réflexe de qui recopie une IA.",
      tone: behavior.pastedRatio >= BEHAVIOR_THRESHOLDS.pastedRatioAlert ? "alert" : "warn",
    });
  }

  const speedIsMeaningful =
    behavior.typingMs >= BEHAVIOR_THRESHOLDS.minTypingMs &&
    behavior.finalLength >= BEHAVIOR_THRESHOLDS.minLengthForSpeed;

  if (speedIsMeaningful) {
    chips.push({
      icon: behavior.superhumanSpeed ? "⚡" : "⌨️",
      label: `${Math.round(behavior.charsPerSecond)} car/s`,
      title:
        `${behavior.finalLength} caractères en ${formatSeconds(behavior.typingMs)} s. ` +
        (behavior.superhumanSpeed
          ? "Au-delà de ce que des doigts humains produisent : texte vraisemblablement collé ou injecté."
          : "Vitesse de frappe compatible avec une rédaction humaine."),
      tone: behavior.superhumanSpeed ? "alert" : "neutral",
    });
  }

  if (behavior.corrections === 0 && behavior.finalLength >= 80 && behavior.pasteCount === 0) {
    chips.push({
      icon: "🎯",
      label: "zéro correction",
      title:
        "Aucun Backspace sur une réponse longue : écrire du premier jet sans la moindre " +
        "hésitation est rare chez un humain.",
      tone: "warn",
    });
  } else if (behavior.corrections > 0) {
    chips.push({
      icon: "✏️",
      label: `${behavior.corrections} correction${behavior.corrections > 1 ? "s" : ""}`,
      title:
        `${behavior.corrections} retour(s) en arrière pendant la rédaction. ` +
        "Hésiter et se reprendre est plutôt bon signe pour un humain.",
      tone: "neutral",
    });
  }

  return chips;
}

/** Puce de synthèse du score stylistique, suivie des indices les plus parlants. */
export function buildStyleChips(analysis: StyleAnalysis): EvidenceChip[] {
  const machineClues = analysis.clues.filter((clue) => clue.weight > 0);
  const humanClues = analysis.clues.filter((clue) => clue.weight < 0);

  const summary: EvidenceChip = {
    icon: analysis.score >= STYLE_THRESHOLDS.suspicious ? "🤖" : "🧑",
    label: `style ${analysis.score}/100`,
    title:
      `Score stylistique « machine » : ${analysis.score}/100. ` +
      (machineClues.length > 0
        ? `Relevé : ${machineClues.map((clue) => clue.label).join(" ; ")}.`
        : "Aucun marqueur de rédaction automatique relevé.") +
      (humanClues.length > 0
        ? ` En votre faveur : ${humanClues.map((clue) => clue.label).join(" ; ")}.`
        : ""),
    tone:
      analysis.score >= STYLE_THRESHOLDS.machine
        ? "alert"
        : analysis.score >= STYLE_THRESHOLDS.suspicious
          ? "warn"
          : "neutral",
  };

  // On met en avant au plus deux indices « machine », les plus lourds.
  const highlights: EvidenceChip[] = machineClues.slice(0, 2).map((clue) => ({
    icon: "🔍",
    label: clue.label,
    title: `Indice stylistique relevé par l'Inspecteur : ${clue.label}.`,
    tone: clue.weight >= 16 ? "alert" : "warn",
  }));

  return [summary, ...highlights];
}
