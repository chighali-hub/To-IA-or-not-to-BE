"use client";

/**
 * Puces d'indices affichées sous une réponse du visiteur.
 *
 * Chaque puce porte une infobulle (`title`) qui explique ce qui a été mesuré :
 * les indices doivent rester lisibles et honnêtes, jamais magiques.
 */

import type { EvidenceChip } from "../types";
import styles from "./EvidenceChips.module.css";

export interface EvidenceChipsProps {
  chips: readonly EvidenceChip[];
}

const TONE_CLASS: Record<EvidenceChip["tone"], string> = {
  neutral: "",
  warn: styles.toneWarn ?? "",
  alert: styles.toneAlert ?? "",
};

export default function EvidenceChips({ chips }: EvidenceChipsProps) {
  if (chips.length === 0) return null;

  return (
    <ul className={styles.list} aria-label="Indices relevés sur cette réponse">
      {chips.map((chip, index) => (
        <li
          key={`${chip.label}-${index}`}
          className={`${styles.chip} ${TONE_CLASS[chip.tone]}`}
          title={chip.title}
        >
          <span className={styles.icon} aria-hidden="true">
            {chip.icon}
          </span>
          <span>{chip.label}</span>
        </li>
      ))}
    </ul>
  );
}
