"use client";

/**
 * Panneau d'interrogatoire : en-tête, jauge, fil de discussion, saisie,
 * verdict. C'est ici que vivent l'accessibilité (dialogue modal, piège de
 * focus, zone `aria-live`) et le raccourci Échap.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import { MAX_MESSAGE_LENGTH, MAX_TURNS } from "../config";
import { useInterrogation } from "../hooks/useInterrogation";
import { useTypingSignals } from "../hooks/useTypingSignals";
import MessageBubble, { TypingBubble } from "./MessageBubble";
import SuspicionMeter from "./SuspicionMeter";
import VerdictCard from "./VerdictCard";
import { CloseIcon, DetectiveHatIcon, SendIcon } from "./icons";
import styles from "./DetectivePanel.module.css";

export interface DetectivePanelProps {
  /** Chemin de la route API. */
  apiPath: string;
  /** Demande la fermeture au composant parent. */
  onClose: () => void;
}

/** Sélecteur des éléments focalisables, pour le piège de focus. */
const FOCUSABLE =
  'button:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/** Durée d'affichage de la réplique d'adieu avant fermeture (ms). */
const QUIT_DELAY_MS = 1600;

export default function DetectivePanel({ apiPath, onClose }: DetectivePanelProps) {
  const game = useInterrogation(apiPath);
  const typing = useTypingSignals();
  const [draft, setDraft] = useState("");

  const panelRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const quitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { start, abort, quit, send } = game;

  // --- Cycle de vie -------------------------------------------------------

  // Ouverture de l'interrogatoire, et annulation de tout appel en vol à la
  // fermeture du panneau (exigence : aucune requête ne survit à la sortie).
  useEffect(() => {
    start();
    return () => {
      abort();
      if (quitTimerRef.current !== null) clearTimeout(quitTimerRef.current);
    };
  }, [start, abort]);

  // Focus initial sur le champ de saisie.
  useEffect(() => {
    const target = textareaRef.current ?? panelRef.current;
    target?.focus();
  }, []);

  // Défilement automatique vers le dernier message.
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [game.messages, game.busy, game.verdict]);

  // --- Abandon ------------------------------------------------------------

  /** Quitte l'interrogatoire : réplique locale puis fermeture. Aucun appel API. */
  const handleQuit = useCallback(() => {
    if (quitTimerRef.current !== null) return;
    quit();
    quitTimerRef.current = setTimeout(onClose, QUIT_DELAY_MS);
  }, [onClose, quit]);

  /** Échap : abandon en cours de partie, simple fermeture une fois conclu. */
  const handleEscape = useCallback(() => {
    if (game.phase === "verdict" || game.phase === "quit") {
      onClose();
      return;
    }
    handleQuit();
  }, [game.phase, handleQuit, onClose]);

  // --- Clavier : Échap + piège de focus -----------------------------------

  const handlePanelKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        handleEscape();
        return;
      }

      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      // Le focus ne doit jamais sortir du dialogue modal.
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    },
    [handleEscape],
  );

  // --- Envoi --------------------------------------------------------------

  const trimmedDraft = draft.trim();
  const canSend = game.canAnswer && trimmedDraft.length > 0;

  const handleSend = useCallback(() => {
    if (!canSend) return;
    send(draft, typing.snapshot(draft.trim()));
    typing.reset();
    setDraft("");
  }, [canSend, draft, send, typing]);

  const handleTextareaKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
      typing.handleKeyDown(event);
      // Entrée envoie, Maj+Entrée insère un saut de ligne.
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        handleSend();
      }
    },
    [handleSend, typing],
  );

  // --- Affichage ----------------------------------------------------------

  const answerNumber = Math.min(game.answersGiven + 1, MAX_TURNS);
  const showComposer = game.phase !== "verdict" && game.phase !== "quit";
  const remaining = MAX_MESSAGE_LENGTH - draft.length;

  const statusText =
    game.phase === "verdict"
      ? "Dossier clos."
      : game.phase === "quit"
        ? "Enquête abandonnée."
        : game.busy
          ? "L'Inspecteur réfléchit…"
          : "En pleine enquête…";

  return (
    <>
      <div className={styles.overlay} onClick={handleEscape} aria-hidden="true" />

      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="det-panel-title"
        onKeyDown={handlePanelKeyDown}
        tabIndex={-1}
      >
        <header className={styles.header}>
          <span className={styles.avatar} aria-hidden="true">
            <DetectiveHatIcon size={24} />
          </span>

          <div className={styles.identity}>
            <h2 className={styles.name} id="det-panel-title">
              L&apos;Inspecteur
            </h2>
            <span className={styles.status}>
              <span className={styles.statusDot} aria-hidden="true" />
              {statusText}
            </span>
          </div>

          <span className={styles.counter}>
            Réponse {answerNumber} / {MAX_TURNS}
          </span>

          <button
            type="button"
            className={styles.iconButton}
            onClick={handleEscape}
            aria-label="Fermer l'interrogatoire"
          >
            <CloseIcon />
          </button>
        </header>

        <SuspicionMeter value={game.suspicion} />

        <div className={styles.thread}>
          <p className={styles.intro}>
            Test de Turing inversé : prouvez que vous êtes humain en {MAX_TURNS} réponses
            maximum. Vos collages et votre vitesse de frappe sont observés.
          </p>

          {/* Les nouveaux messages sont annoncés aux lecteurs d'écran. */}
          <div style={{ display: "contents" }} aria-live="polite" aria-atomic="false">
            {game.messages.map((message) => (
              <MessageBubble key={message.id} message={message} />
            ))}
            {game.busy && <TypingBubble />}
          </div>

          {game.error !== null && (
            <div className={styles.error} role="alert">
              <span>{game.error}</span>
              <button type="button" className={styles.retryButton} onClick={game.retry}>
                Réessayer
              </button>
            </div>
          )}

          {game.verdict !== null && (
            <VerdictCard verdict={game.verdict} onRestart={game.restart} onClose={onClose} />
          )}

          <div ref={threadEndRef} />
        </div>

        {showComposer && (
          <div className={styles.composer}>
            <div className={styles.inputRow}>
              <label className={styles.visuallyHidden} htmlFor="det-answer">
                Votre réponse à l&apos;Inspecteur
              </label>
              <textarea
                id="det-answer"
                ref={textareaRef}
                className={styles.textarea}
                value={draft}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder={
                  game.canAnswer ? "Répondez à l'Inspecteur…" : "Patientez un instant…"
                }
                disabled={!game.canAnswer}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleTextareaKeyDown}
                onPaste={typing.handlePaste}
                rows={2}
              />
              <button
                type="button"
                className={styles.sendButton}
                onClick={handleSend}
                disabled={!canSend}
                aria-label="Envoyer la réponse"
              >
                <SendIcon size={20} />
              </button>
            </div>

            <div className={styles.composerFooter}>
              <span className={styles.hint}>Entrée pour envoyer · Maj+Entrée : nouvelle ligne</span>
              <span className={`${styles.count} ${remaining < 100 ? styles.countWarn : ""}`}>
                {draft.length} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>

            <button type="button" className={styles.quitButton} onClick={handleQuit}>
              Quitter l&apos;interrogatoire (Échap)
            </button>
          </div>
        )}
      </div>
    </>
  );
}
