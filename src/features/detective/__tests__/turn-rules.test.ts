/** Bornes de la partie : 5 réponses minimum, 8 maximum, conclusion forcée. */

import { describe, expect, it } from "vitest";

import { MAX_TURNS, MIN_TURNS } from "../config";
import {
  canConclude,
  canStillAnswer,
  countVisitorAnswers,
  mustConclude,
  shouldConclude,
} from "../turn-rules";
import type { WireEntry } from "../types";

/** Fabrique une transcription de `answers` réponses entrecoupées de répliques. */
function transcript(answers: number): WireEntry[] {
  const entries: WireEntry[] = [{ role: "detective", text: "Question d'ouverture ?" }];
  for (let index = 0; index < answers; index += 1) {
    entries.push({ role: "visitor", text: `réponse ${index + 1}` });
    entries.push({ role: "detective", text: `relance ${index + 1}` });
  }
  return entries;
}

describe("countVisitorAnswers", () => {
  it("ne compte que les réponses du visiteur", () => {
    expect(countVisitorAnswers(transcript(0))).toBe(0);
    expect(countVisitorAnswers(transcript(3))).toBe(3);
    expect(countVisitorAnswers(transcript(MAX_TURNS))).toBe(MAX_TURNS);
  });

  it("renvoie 0 pour une transcription vide", () => {
    expect(countVisitorAnswers([])).toBe(0);
  });
});

describe("canConclude", () => {
  it("refuse de conclure avant le minimum, même si le détective le demande", () => {
    for (let answers = 0; answers < MIN_TURNS; answers += 1) {
      expect(canConclude(answers, true)).toBe(false);
    }
  });

  it("autorise la conclusion à partir du minimum si le détective est fixé", () => {
    expect(canConclude(MIN_TURNS, true)).toBe(true);
    expect(canConclude(MIN_TURNS + 1, true)).toBe(true);
  });

  it("ne conclut pas si le détective n'est pas fixé", () => {
    expect(canConclude(MIN_TURNS, false)).toBe(false);
    expect(canConclude(MAX_TURNS - 1, false)).toBe(false);
  });
});

describe("mustConclude", () => {
  it("force la conclusion exactement au plafond", () => {
    expect(mustConclude(MAX_TURNS - 1)).toBe(false);
    expect(mustConclude(MAX_TURNS)).toBe(true);
    expect(mustConclude(MAX_TURNS + 1)).toBe(true);
  });
});

describe("shouldConclude", () => {
  it("conclut au plafond même si le détective veut continuer", () => {
    expect(shouldConclude(MAX_TURNS, false)).toBe(true);
  });

  it("laisse jouer tant que le minimum n'est pas atteint", () => {
    expect(shouldConclude(MIN_TURNS - 1, true)).toBe(false);
  });

  it("suit le détective entre le minimum et le plafond", () => {
    expect(shouldConclude(MIN_TURNS, true)).toBe(true);
    expect(shouldConclude(MIN_TURNS, false)).toBe(false);
  });
});

describe("canStillAnswer", () => {
  it("bloque la saisie une fois le plafond atteint", () => {
    expect(canStillAnswer(MAX_TURNS - 1)).toBe(true);
    expect(canStillAnswer(MAX_TURNS)).toBe(false);
  });
});

describe("cohérence des bornes", () => {
  it("respecte l'énoncé du défi : 5 à 8 réponses", () => {
    expect(MIN_TURNS).toBe(5);
    expect(MAX_TURNS).toBe(8);
    expect(MIN_TURNS).toBeLessThan(MAX_TURNS);
  });
});
