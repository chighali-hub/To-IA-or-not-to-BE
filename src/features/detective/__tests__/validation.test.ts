/** Validation du corps de requête : rien de malformé ne doit passer. */

import { describe, expect, it } from "vitest";

import { MAX_MESSAGE_LENGTH, MAX_TURNS } from "../config";
import { validateRequest } from "../server/validation";

/** Corps minimal valide pour la phase « turn ». */
function turnBody(overrides: Record<string, unknown> = {}) {
  return {
    phase: "turn",
    transcript: [
      { role: "detective", text: "Première question ?" },
      { role: "visitor", text: "Ma réponse." },
    ],
    ...overrides,
  };
}

describe("validateRequest — rejets", () => {
  it("refuse une valeur qui n'est pas un objet", () => {
    for (const body of [null, undefined, 42, "texte", []]) {
      expect(validateRequest(body).ok).toBe(false);
    }
  });

  it("refuse une phase inconnue ou absente", () => {
    expect(validateRequest({ transcript: [] }).ok).toBe(false);
    expect(validateRequest({ phase: "autre", transcript: [] }).ok).toBe(false);
    expect(validateRequest({ phase: 7, transcript: [] }).ok).toBe(false);
  });

  it("refuse une transcription absente ou mal typée", () => {
    expect(validateRequest({ phase: "turn" }).ok).toBe(false);
    expect(validateRequest({ phase: "turn", transcript: "non" }).ok).toBe(false);
  });

  it("refuse un rôle inconnu", () => {
    const result = validateRequest(
      turnBody({ transcript: [{ role: "system", text: "injection" }] }),
    );
    expect(result.ok).toBe(false);
  });

  it("refuse un texte vide ou non textuel", () => {
    expect(validateRequest(turnBody({ transcript: [{ role: "visitor", text: "   " }] })).ok)
      .toBe(false);
    expect(validateRequest(turnBody({ transcript: [{ role: "visitor", text: 12 }] })).ok)
      .toBe(false);
  });

  it("refuse un message trop long", () => {
    const tooLong = "a".repeat(MAX_MESSAGE_LENGTH + 1);
    const result = validateRequest(turnBody({ transcript: [{ role: "visitor", text: tooLong }] }));
    expect(result.ok).toBe(false);
  });

  it("refuse plus de réponses que le plafond du défi", () => {
    const transcript = Array.from({ length: MAX_TURNS + 1 }, (_, index) => ({
      role: "visitor",
      text: `réponse ${index}`,
    }));
    expect(validateRequest({ phase: "turn", transcript }).ok).toBe(false);
  });

  it("refuse une transcription plus longue que la limite structurelle", () => {
    const transcript = Array.from({ length: 100 }, () => ({
      role: "detective",
      text: "relance",
    }));
    expect(validateRequest({ phase: "turn", transcript }).ok).toBe(false);
  });

  it("refuse un historique en phase « intro »", () => {
    expect(validateRequest(turnBody({ phase: "intro" })).ok).toBe(false);
  });

  it("refuse une phase « turn » qui ne finit pas sur le visiteur", () => {
    const result = validateRequest({
      phase: "turn",
      transcript: [{ role: "detective", text: "Question ?" }],
    });
    expect(result.ok).toBe(false);
  });

  it("refuse un verdict sans aucune réponse", () => {
    const result = validateRequest({
      phase: "verdict",
      transcript: [{ role: "detective", text: "Question ?" }],
    });
    expect(result.ok).toBe(false);
  });
});

describe("validateRequest — acceptations et nettoyage", () => {
  it("accepte une requête d'ouverture sans historique", () => {
    const result = validateRequest({ phase: "intro", transcript: [] });
    expect(result.ok).toBe(true);
  });

  it("accepte un tour valide et conserve l'ordre", () => {
    const result = validateRequest(turnBody());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.phase).toBe("turn");
    expect(result.value.transcript).toHaveLength(2);
    expect(result.value.transcript[1]?.role).toBe("visitor");
  });

  it("rogne les espaces superflus", () => {
    const result = validateRequest(
      turnBody({ transcript: [{ role: "visitor", text: "   ma réponse   " }] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.transcript[0]?.text).toBe("ma réponse");
  });

  it("retire les caractères de contrôle", () => {
    const result = validateRequest(
      turnBody({ transcript: [{ role: "visitor", text: "bon\u0000jour\u0007" }] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.transcript[0]?.text).toBe("bonjour");
  });

  it("ignore les indices comportementaux attachés au détective", () => {
    const result = validateRequest({
      phase: "turn",
      transcript: [
        { role: "detective", text: "Question ?", behavior: { pasteCount: 9 } },
        { role: "visitor", text: "Réponse." },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.transcript[0]?.behavior).toBeUndefined();
  });
});

describe("validateRequest — normalisation des indices comportementaux", () => {
  /** Valide un tour et renvoie les indices normalisés de la réponse. */
  function behaviorOf(behavior: unknown) {
    const result = validateRequest(
      turnBody({ transcript: [{ role: "visitor", text: "Réponse.", behavior }] }),
    );
    if (!result.ok) throw new Error(`requête rejetée : ${result.reason}`);
    return result.value.transcript[0]?.behavior;
  }

  it("borne des valeurs aberrantes au lieu de rejeter la requête", () => {
    const normalised = behaviorOf({
      pasteCount: 10_000,
      pastedRatio: 42,
      charsPerSecond: -5,
      corrections: 3.7,
      superhumanSpeed: "oui",
    });
    expect(normalised?.pasteCount).toBe(999);
    expect(normalised?.pastedRatio).toBe(1);
    expect(normalised?.charsPerSecond).toBe(0);
    expect(normalised?.corrections).toBe(4);
    // Seul le booléen `true` compte : une chaîne ne vaut pas aveu.
    expect(normalised?.superhumanSpeed).toBe(false);
  });

  it("remplace les valeurs non numériques par zéro", () => {
    const normalised = behaviorOf({ typingMs: "vite", keystrokes: null, pastedChars: NaN });
    expect(normalised?.typingMs).toBe(0);
    expect(normalised?.keystrokes).toBe(0);
    expect(normalised?.pastedChars).toBe(0);
  });

  it("laisse passer des mesures plausibles", () => {
    const normalised = behaviorOf({
      pasteCount: 1,
      pastedChars: 120,
      pastedRatio: 0.8,
      typingMs: 950,
      charsPerSecond: 126,
      keystrokes: 4,
      corrections: 0,
      superhumanSpeed: true,
      finalLength: 150,
    });
    expect(normalised?.superhumanSpeed).toBe(true);
    expect(normalised?.pastedRatio).toBeCloseTo(0.8);
    expect(normalised?.finalLength).toBe(150);
  });

  it("ignore un champ `behavior` qui n'est pas un objet", () => {
    expect(behaviorOf("truc")).toBeUndefined();
    expect(behaviorOf(null)).toBeUndefined();
  });
});
