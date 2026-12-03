"use client";

/** Bulle de message, avec ses éventuelles puces d'indices. */

import type { ChatMessage } from "../types";
import EvidenceChips from "./EvidenceChips";
import styles from "./MessageBubble.module.css";

export interface MessageBubbleProps {
  message: ChatMessage;
}

export default function MessageBubble({ message }: MessageBubbleProps) {
  const isDetective = message.role === "detective";

  return (
    <div
      className={`${styles.row} ${isDetective ? styles.rowDetective : styles.rowVisitor}`}
    >
      <span className={styles.author}>{isDetective ? "L'Inspecteur" : "Vous"}</span>
      <div
        className={`${styles.bubble} ${
          isDetective ? styles.bubbleDetective : styles.bubbleVisitor
        }`}
      >
        {message.text}
      </div>
      {message.evidence && message.evidence.length > 0 && (
        <EvidenceChips chips={message.evidence} />
      )}
    </div>
  );
}

/** Bulle animée affichée pendant l'attente de la réplique. */
export function TypingBubble() {
  return (
    <div className={`${styles.row} ${styles.rowDetective}`}>
      <span className={styles.author}>L&apos;Inspecteur</span>
      <div className={`${styles.bubble} ${styles.bubbleDetective} ${styles.typing}`}>
        <span className={styles.dot} />
        <span className={styles.dot} />
        <span className={styles.dot} />
      </div>
    </div>
  );
}
