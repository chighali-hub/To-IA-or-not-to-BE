"use client";

/**
 * Machine à états de l'interrogatoire, côté client.
 *
 * Enchaînement : idle → intro → playing → awaiting → verdict
 * (+ `error` récupérable et `quit`, accessible à tout moment).
 *
 * Le serveur étant sans état, c'est ce hook qui conserve la transcription
 * complète et la renvoie intégralement à chaque appel. La transcription vit
 * dans une `ref` : elle est ainsi lisible en dehors du cycle de rendu, sans
 * effet de bord dans un updater `setState`.
 */

import { useCallback, useRef, useState } from "react";

import { MAX_TURNS } from "../config";
import { buildBehaviorChips } from "../evidence";
import { canStillAnswer } from "../turn-rules";
import type {
  BehaviorSignals,
  ChatMessage,
  DetectiveRequest,
  DetectiveResponse,
  GamePhase,
  Verdict,
  WireEntry,
} from "../types";

/** Réplique locale affichée quand le visiteur abandonne : aucun appel réseau. */
export const QUIT_LINE = "Fuir, c'est presque un aveu… mais tu es libre. 🚪";

/** Message générique en cas de problème réseau. */
const NETWORK_ERROR = "Mon informateur ne répond plus… Réessaie dans un instant.";

/** Identifiants de messages, stables et sans dépendance externe. */
let messageCounter = 0;
function nextId(prefix: string): string {
  messageCounter += 1;
  return `${prefix}-${messageCounter}`;
}

/** Vrai si l'erreur vient d'une annulation volontaire. */
function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** État exposé au panneau. */
export interface InterrogationState {
  phase: GamePhase;
  messages: ChatMessage[];
  suspicion: number;
  answersGiven: number;
  verdict: Verdict | null;
  error: string | null;
}

/** État + actions exposés au panneau. */
export interface InterrogationApi extends InterrogationState {
  /** Vrai pendant un appel réseau. */
  busy: boolean;
  /** Vrai si le visiteur peut encore écrire. */
  canAnswer: boolean;
  /** Lance l'interrogatoire (question d'ouverture). */
  start: () => void;
  /** Envoie une réponse du visiteur. */
  send: (text: string, behavior: BehaviorSignals) => void;
  /** Relance le dernier appel échoué. */
  retry: () => void;
  /** Abandonne : réplique locale, aucun appel réseau. */
  quit: () => void;
  /** Repart de zéro après un verdict. */
  restart: () => void;
  /** Annule tout appel en cours (fermeture du panneau). */
  abort: () => void;
}

/** Convertit les messages affichés en transcription réseau. */
function toTranscript(messages: readonly ChatMessage[]): WireEntry[] {
  return messages.map((message) =>
    message.role === "visitor"
      ? { role: message.role, text: message.text, behavior: message.behavior }
      : { role: message.role, text: message.text },
  );
}

const INITIAL_STATE: InterrogationState = {
  phase: "idle",
  messages: [],
  suspicion: 50,
  answersGiven: 0,
  verdict: null,
  error: null,
};

export function useInterrogation(apiPath: string): InterrogationApi {
  const [state, setState] = useState<InterrogationState>(INITIAL_STATE);
  const [busy, setBusy] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  /** Source de vérité de la transcription, lisible hors rendu. */
  const messagesRef = useRef<ChatMessage[]>([]);
  /** Dernière requête envoyée, rejouée par « Réessayer ». */
  const lastRequestRef = useRef<DetectiveRequest | null>(null);
  /** Empêche un double démarrage (mode strict de React, double clic). */
  const startedRef = useRef(false);

  /** Annule uniquement la requête réseau en vol (usage interne). */
  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  /**
   * Annulation publique : coupe la requête en cours ET rouvre la possibilité
   * de relancer l'ouverture. Indispensable pour que le double montage des
   * effets en mode strict (React, développement) ne laisse pas le panneau
   * vide après que le premier appel a été annulé.
   */
  const abort = useCallback(() => {
    cancelInFlight();
    startedRef.current = false;
  }, [cancelInFlight]);

  /** Envoie une requête à la route API et renvoie la réponse typée. */
  const post = useCallback(
    async (payload: DetectiveRequest): Promise<DetectiveResponse> => {
      // On coupe une éventuelle requête précédente sans toucher au verrou
      // de démarrage, sinon un enchaînement interne le relâcherait.
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;

      const response = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      // La route renvoie toujours du JSON, y compris pour les erreurs.
      return (await response.json()) as DetectiveResponse;
    },
    [cancelInFlight, apiPath],
  );

  /** Bascule l'état en erreur récupérable. */
  const applyError = useCallback((message: string) => {
    setState((previous) => ({ ...previous, phase: "error", error: message }));
  }, []);

  /** Demande le verdict final à partir d'une transcription donnée. */
  const concludeWith = useCallback(
    async (messages: readonly ChatMessage[]) => {
      const payload: DetectiveRequest = {
        phase: "verdict",
        transcript: toTranscript(messages),
      };
      lastRequestRef.current = payload;
      setBusy(true);
      setState((previous) => ({ ...previous, phase: "awaiting", error: null }));

      try {
        const result = await post(payload);
        if (result.kind === "error") {
          applyError(result.message);
          return;
        }
        if (result.kind !== "verdict") {
          applyError(NETWORK_ERROR);
          return;
        }
        lastRequestRef.current = null;
        setState((previous) => ({
          ...previous,
          phase: "verdict",
          verdict: result.verdict,
          error: null,
        }));
      } catch (error) {
        if (isAbortError(error)) return;
        applyError(NETWORK_ERROR);
      } finally {
        setBusy(false);
      }
    },
    [applyError, post],
  );

  /** Exécute une étape d'ouverture ou de tour, puis enchaîne si besoin. */
  const runStep = useCallback(
    async (payload: DetectiveRequest) => {
      if (payload.phase === "verdict") {
        await concludeWith(messagesRef.current);
        return;
      }

      lastRequestRef.current = payload;
      setBusy(true);
      setState((previous) => ({ ...previous, error: null }));

      let conclude = false;

      try {
        const result = await post(payload);

        if (result.kind === "error") {
          applyError(result.message);
          return;
        }
        if (result.kind === "verdict") {
          lastRequestRef.current = null;
          setState((previous) => ({
            ...previous,
            phase: "verdict",
            verdict: result.verdict,
            error: null,
          }));
          return;
        }

        // Réplique du détective. On en profite pour remplacer les indices de
        // la dernière réponse du visiteur par ceux consolidés au serveur
        // (comportement + style), les seuls qui fassent autorité.
        const messages = messagesRef.current.slice();
        if (result.evidence.length > 0) {
          for (let index = messages.length - 1; index >= 0; index -= 1) {
            const candidate = messages[index];
            if (candidate && candidate.role === "visitor") {
              messages[index] = { ...candidate, evidence: result.evidence };
              break;
            }
          }
        }
        messages.push({ id: nextId("det"), role: "detective", text: result.reply });
        messagesRef.current = messages;

        setState((previous) => ({
          ...previous,
          phase: "playing",
          messages,
          suspicion: result.suspicion,
          answersGiven: result.answersGiven,
          error: null,
        }));

        lastRequestRef.current = null;
        conclude = result.mustConclude;
      } catch (error) {
        if (isAbortError(error)) return;
        applyError(NETWORK_ERROR);
      } finally {
        setBusy(false);
      }

      // Bornes de tours : le serveur a tranché, on enchaîne sur le verdict.
      if (conclude) {
        await concludeWith(messagesRef.current);
      }
    },
    [applyError, concludeWith, post],
  );

  const start = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    messagesRef.current = [];
    setState({ ...INITIAL_STATE, phase: "intro" });
    void runStep({ phase: "intro", transcript: [] });
  }, [runStep]);

  const send = useCallback(
    (text: string, behavior: BehaviorSignals) => {
      const trimmed = text.trim();
      if (trimmed.length === 0) return;

      const visitorMessage: ChatMessage = {
        id: nextId("vis"),
        role: "visitor",
        text: trimmed,
        behavior,
        // Indices comportementaux affichés immédiatement ; le serveur
        // renverra ensuite la liste consolidée.
        evidence: buildBehaviorChips(behavior),
      };

      const messages = [...messagesRef.current, visitorMessage];
      messagesRef.current = messages;

      setState((previous) => ({
        ...previous,
        phase: "awaiting",
        messages,
        answersGiven: previous.answersGiven + 1,
        error: null,
      }));

      void runStep({ phase: "turn", transcript: toTranscript(messages) });
    },
    [runStep],
  );

  const retry = useCallback(() => {
    const payload = lastRequestRef.current;
    if (!payload) return;
    void runStep(payload);
  }, [runStep]);

  const quit = useCallback(() => {
    abort();
    startedRef.current = false;
    lastRequestRef.current = null;
    setBusy(false);

    const messages = [
      ...messagesRef.current,
      { id: nextId("det"), role: "detective" as const, text: QUIT_LINE },
    ];
    messagesRef.current = messages;

    setState((previous) => ({ ...previous, phase: "quit", messages, error: null }));
  }, [abort]);

  const restart = useCallback(() => {
    abort();
    startedRef.current = false;
    lastRequestRef.current = null;
    messagesRef.current = [];
    setBusy(false);
    setState(INITIAL_STATE);
    start();
  }, [abort, start]);

  return {
    ...state,
    busy,
    canAnswer:
      !busy &&
      state.phase !== "verdict" &&
      state.phase !== "quit" &&
      state.phase !== "intro" &&
      state.phase !== "idle" &&
      canStillAnswer(state.answersGiven),
    start,
    send,
    retry,
    quit,
    restart,
    abort,
  };
}

/** Nombre maximum de réponses, ré-exporté pour l'affichage du compteur. */
export { MAX_TURNS };
