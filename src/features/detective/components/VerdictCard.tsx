"use client";

/**
 * Carte de verdict final : tampon, confiance, arguments, réplique de sortie.
 * C'est l'aboutissement de l'interrogatoire, donc la pièce la plus soignée.
 */

import type { Verdict, VerdictKind } from "../types";
import styles from "./VerdictCard.module.css";

export interface VerdictCardProps {
  verdict: Verdict;
  /** Relance une partie complète. */
  onRestart: () => void;
  /** Ferme le panneau. */
  onClose: () => void;
}

/** Libellé affiché dans le tampon. */
const STAMP_LABEL: Record<VerdictKind, string> = {
  HUMAIN: "Humain",
  IA: "Intelligence artificielle",
  HUMAIN_TRICHEUR: "Humain assisté",
};

/** Classe de couleur du tampon, par verdict. */
const STAMP_CLASS: Record<VerdictKind, string> = {
  HUMAIN: styles.stampHUMAIN,
  IA: styles.stampIA,
  HUMAIN_TRICHEUR: styles.stampHUMAIN_TRICHEUR,
};

export default function VerdictCard({ verdict, onRestart, onClose }: VerdictCardProps) {
  const suspects = verdict.suspectAnswers;

  return (
    <section className={styles.card} aria-label="Verdict de l'Inspecteur">
      <header className={styles.header}>
        <span className={`${styles.stamp} ${STAMP_CLASS[verdict.verdict]}`}>
          {STAMP_LABEL[verdict.verdict]}
        </span>
        <div className={styles.confidence}>
          <span className={styles.confidenceValue}>{verdict.confidence} %</span>
          <span className={styles.confidenceLabel}>de certitude</span>
        </div>
      </header>

      <h3 className={styles.headline}>{verdict.headline}</h3>

      <div>
        <p className={styles.sectionTitle}>Pièces au dossier</p>
        <ul className={styles.arguments}>
          {verdict.arguments.map((argument, index) => (
            <li key={index} className={styles.argument}>
              <span className={styles.bullet} aria-hidden="true">
                {index + 1}
              </span>
              <span>{argument}</span>
            </li>
          ))}
        </ul>
      </div>

      {suspects.length > 0 && (
        <p className={styles.suspects}>
          {suspects.length === 1
            ? `Réponse n° ${suspects[0]} : celle-là, je la soupçonne d'avoir été écrite par une machine.`
            : `Réponses n° ${suspects.join(", ")} : celles-là sentent la machine à plein nez.`}
        </p>
      )}

      <p className={styles.closing}>« {verdict.closingLine} »</p>

      <div className={styles.actions}>
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onRestart}>
          Nouvel interrogatoire
        </button>
        <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={onClose}>
          Fermer
        </button>
      </div>
    </section>
  );
}
