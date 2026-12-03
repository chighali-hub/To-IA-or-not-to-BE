"use client";

/**
 * Jauge de soupçon affichée sous l'en-tête du panneau.
 * Doublée d'un `role="meter"` pour les lecteurs d'écran.
 */

import styles from "./SuspicionMeter.module.css";

export interface SuspicionMeterProps {
  /** Niveau de soupçon, 0-100. */
  value: number;
}

/** Commentaire qualitatif, pour que la jauge ne soit pas qu'une couleur. */
function captionFor(value: number): string {
  if (value >= 80) return "Je ne crois plus un mot de ce que tu écris.";
  if (value >= 60) return "Quelque chose cloche dans tes réponses.";
  if (value >= 40) return "Je réserve mon jugement. Pour l'instant.";
  if (value >= 20) return "Tu as l'air sincère. C'est louche aussi.";
  return "Tu respires l'humain. Méfiance quand même.";
}

export default function SuspicionMeter({ value }: SuspicionMeterProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));

  return (
    <div className={styles.wrapper}>
      <div className={styles.labels}>
        <span>Niveau de soupçon</span>
        <span className={styles.value}>{clamped} %</span>
      </div>
      <div
        className={styles.track}
        role="meter"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Niveau de soupçon de l'Inspecteur"
      >
        <div className={styles.fill} style={{ width: `${clamped}%` }} />
      </div>
      <p className={styles.caption}>{captionFor(clamped)}</p>
    </div>
  );
}
