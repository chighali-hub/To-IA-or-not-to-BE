"use client";

/**
 * Mesure des indices comportementaux pendant la rédaction d'une réponse.
 *
 * Tout est mesuré dans le navigateur : collages, vitesse de frappe, nombre de
 * touches réellement pressées, corrections. Le serveur borne ensuite ces
 * valeurs et ne les traite que comme des présomptions — un client peut mentir.
 *
 * Rien n'est stocké, rien n'est envoyé en dehors de l'appel de jeu.
 */

import { useCallback, useRef } from "react";
import type { ClipboardEvent, KeyboardEvent } from "react";

import { BEHAVIOR_THRESHOLDS } from "../config";
import type { BehaviorSignals } from "../types";

/** Compteurs accumulés pour la réponse en cours. */
interface Counters {
  firstInputAt: number | null;
  keystrokes: number;
  corrections: number;
  pasteCount: number;
  pastedChars: number;
}

/** État neutre, réinitialisé après chaque envoi. */
function emptyCounters(): Counters {
  return {
    firstInputAt: null,
    keystrokes: 0,
    corrections: 0,
    pasteCount: 0,
    pastedChars: 0,
  };
}

/** Indices neutres, utilisés quand rien n'a été mesuré. */
export function emptyBehaviorSignals(finalLength = 0): BehaviorSignals {
  return {
    pasteCount: 0,
    pastedChars: 0,
    pastedRatio: 0,
    typingMs: 0,
    charsPerSecond: 0,
    keystrokes: 0,
    corrections: 0,
    superhumanSpeed: false,
    finalLength,
  };
}

/** Outils renvoyés par le hook, à brancher sur le `<textarea>`. */
export interface TypingTracker {
  /** À brancher sur `onKeyDown`. */
  handleKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** À brancher sur `onPaste`. */
  handlePaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  /** Fige les mesures pour le texte envoyé. */
  snapshot: (finalText: string) => BehaviorSignals;
  /** Remet les compteurs à zéro pour la réponse suivante. */
  reset: () => void;
}

export function useTypingSignals(): TypingTracker {
  const counters = useRef<Counters>(emptyCounters());

  /** Démarre le chronomètre à la première interaction réelle. */
  const markStart = useCallback(() => {
    if (counters.current.firstInputAt === null) {
      counters.current.firstInputAt = Date.now();
    }
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      const { key } = event;

      // Entrée seule envoie le message : ce n'est pas une frappe de contenu.
      if (key === "Enter" && !event.shiftKey) return;

      markStart();

      if (key === "Backspace" || key === "Delete") {
        counters.current.corrections += 1;
        return;
      }
      // Les touches de caractère ont un `key` d'un seul caractère.
      if (key.length === 1) {
        counters.current.keystrokes += 1;
      }
    },
    [markStart],
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLTextAreaElement>) => {
      markStart();
      counters.current.pasteCount += 1;
      counters.current.pastedChars += event.clipboardData.getData("text").length;
    },
    [markStart],
  );

  const reset = useCallback(() => {
    counters.current = emptyCounters();
  }, []);

  const snapshot = useCallback((finalText: string): BehaviorSignals => {
    const current = counters.current;
    const finalLength = finalText.length;

    const typingMs =
      current.firstInputAt === null ? 0 : Math.max(0, Date.now() - current.firstInputAt);

    const charsPerSecond = typingMs > 0 ? (finalLength * 1000) / typingMs : 0;

    const pastedChars = Math.min(current.pastedChars, finalLength);
    const pastedRatio = finalLength > 0 ? pastedChars / finalLength : 0;

    const speedIsMeaningful =
      typingMs >= BEHAVIOR_THRESHOLDS.minTypingMs &&
      finalLength >= BEHAVIOR_THRESHOLDS.minLengthForSpeed;

    return {
      pasteCount: current.pasteCount,
      pastedChars,
      pastedRatio,
      typingMs,
      charsPerSecond,
      keystrokes: current.keystrokes,
      corrections: current.corrections,
      // Une vitesse n'est « surhumaine » que si elle porte sur un texte
      // assez long : trois caractères tapés vite ne prouvent rien.
      superhumanSpeed:
        (speedIsMeaningful && charsPerSecond > BEHAVIOR_THRESHOLDS.superhumanCps) ||
        // Texte long apparu quasi instantanément : collage ou injection.
        (typingMs < BEHAVIOR_THRESHOLDS.minTypingMs &&
          finalLength >= BEHAVIOR_THRESHOLDS.minLengthForSpeed),
      finalLength,
    };
  }, []);

  return { handleKeyDown, handlePaste, snapshot, reset };
}
