/** Heuristiques stylistiques : distinguer une plume humaine d'une sortie d'IA. */

import { describe, expect, it } from "vitest";

import { STYLE_THRESHOLDS } from "../config";
import {
  analyseStyle,
  computeStyleDrift,
  describeStyleScore,
} from "../server/style-analysis";

/** Réponse typique d'un humain pressé. */
const HUMAN_ANSWER = "bah jsp trop... ma grand mère faisait des crêpes, ça sentait le beurre brûlé mdr";

/** Réponse typique d'une IA : structurée, polie, impeccable. */
const AI_ANSWER = [
  "Il est important de noter que ce souvenir peut prendre plusieurs formes.",
  "",
  "- Premièrement, l'odeur joue un rôle central dans la mémoire émotionnelle.",
  "- Deuxièmement, le contexte familial renforce considérablement cet ancrage.",
  "",
  "En conclusion, chaque personne est différente — et il convient de noter que ces",
  "mécanismes restent profondément subjectifs. N'hésitez pas à préciser votre question.",
].join("\n");

describe("analyseStyle — bornes et cas limites", () => {
  it("renvoie un score nul et aucun indice pour un texte vide", () => {
    const result = analyseStyle("   ");
    expect(result.score).toBe(0);
    expect(result.clues).toEqual([]);
  });

  it("garde toujours le score dans [0, 100]", () => {
    for (const text of ["x", HUMAN_ANSWER, AI_ANSWER, AI_ANSWER.repeat(4)]) {
      const { score } = analyseStyle(text);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(100);
    }
  });

  it("trie les indices par poids absolu décroissant", () => {
    const { clues } = analyseStyle(AI_ANSWER);
    const weights = clues.map((clue) => Math.abs(clue.weight));
    expect(weights).toEqual([...weights].sort((a, b) => b - a));
  });
});

describe("analyseStyle — séparation humain / machine", () => {
  it("note la réponse humaine nettement en dessous du seuil de suspicion", () => {
    const { score } = analyseStyle(HUMAN_ANSWER);
    expect(score).toBeLessThan(STYLE_THRESHOLDS.suspicious);
  });

  it("note la réponse d'IA au-dessus du seuil « machine »", () => {
    const { score } = analyseStyle(AI_ANSWER);
    expect(score).toBeGreaterThanOrEqual(STYLE_THRESHOLDS.machine);
  });

  it("classe toujours l'IA au-dessus de l'humain", () => {
    expect(analyseStyle(AI_ANSWER).score).toBeGreaterThan(analyseStyle(HUMAN_ANSWER).score);
  });
});

/** Récupère les codes d'indices relevés, pour des assertions lisibles. */
function codes(text: string): string[] {
  return analyseStyle(text).clues.map((clue) => clue.code);
}

describe("analyseStyle — détecteurs « machine »", () => {
  it("repère une liste à puces", () => {
    expect(codes("- un point\n- deuxième point\n- troisième point")).toContain("bullets");
  });

  it("repère une liste numérotée", () => {
    expect(codes("1. premier\n2. second\n3. troisième")).toContain("bullets");
  });

  it("repère la mise en forme markdown", () => {
    expect(codes("## Mon titre\nDu texte ensuite.")).toContain("markdown");
    expect(codes("Voici un point **vraiment** central ici.")).toContain("markdown");
  });

  it("repère le tiret cadratin", () => {
    expect(codes("Le beurre — celui de Bretagne — change tout.")).toContain("em_dash");
  });

  it("repère les tournures typiques d'IA", () => {
    expect(codes("En tant qu'IA, je ne ressens pas la douleur.")).toContain("ai_formula");
    expect(codes("Il est important de noter que ce point varie.")).toContain("ai_formula");
    expect(codes("N'hésitez pas à me poser d'autres questions.")).toContain("ai_formula");
  });

  it("pèse plus lourd quand plusieurs tournures d'IA s'accumulent", () => {
    const one = analyseStyle("Il est important de noter que oui.");
    const several = analyseStyle(
      "Il est important de noter que oui. En conclusion, n'hésitez pas à demander.",
    );
    const weightOf = (text: ReturnType<typeof analyseStyle>) =>
      text.clues.find((clue) => clue.code === "ai_formula")?.weight ?? 0;
    expect(weightOf(several)).toBeGreaterThan(weightOf(one));
  });

  it("repère les connecteurs logiques soutenus accumulés", () => {
    expect(
      codes("Cependant la question demeure. Par ailleurs le sujet est vaste. Néanmoins j'insiste."),
    ).toContain("formal_connectors");
  });

  it("repère une réponse longue, puis une réponse très longue", () => {
    // ~470 caractères : long pour une question simple.
    expect(codes("Le sujet est vaste et mérite attention. ".repeat(12))).toContain("verbose");
    // ~780 caractères : franchement anormal.
    expect(codes("Le sujet est vaste et mérite attention. ".repeat(20))).toContain("very_verbose");
  });

  it("n'applique qu'un seul palier de longueur à la fois", () => {
    const long = codes("Le sujet est vaste et mérite attention. ".repeat(20));
    expect(long).toContain("very_verbose");
    expect(long).not.toContain("verbose");
  });

  it("repère des phrases longues et uniformes", () => {
    const uniform = [
      "Le premier élément de cette réflexion concerne la mémoire sensorielle et son ancrage profond",
      "Le deuxième élément de cette réflexion concerne le contexte familial et son influence durable",
      "Le troisième élément de cette réflexion concerne la subjectivité et sa portée considérable",
    ].join(". ");
    expect(codes(`${uniform}.`)).toContain("uniform_sentences");
  });
});

describe("analyseStyle — détecteurs « humain »", () => {
  it("repère les emoji", () => {
    expect(codes("Franchement aucune idée 😅")).toContain("emoji");
  });

  it("repère l'argot et les abréviations", () => {
    expect(codes("jsp trop en vrai")).toContain("slang");
  });

  it("repère les élisions orales", () => {
    expect(codes("J'sais pas, faut voir.")).toContain("oral");
  });

  it("repère les lettres étirées", () => {
    expect(codes("Ouiiii carrément")).toContain("stretched_letters");
  });

  it("repère une ponctuation expressive", () => {
    expect(codes("Sérieux ?? Non mais attends...")).toContain("loose_punctuation");
  });

  it("repère un début en minuscule", () => {
    expect(codes("ouais pourquoi pas")).toContain("lowercase_start");
  });

  it("fait baisser le score quand les marqueurs humains s'accumulent", () => {
    const neutral = analyseStyle("Je ne sais pas vraiment quoi répondre à cette question.");
    const human = analyseStyle("jsp vraiment quoi répondre mdr 😅");
    expect(human.score).toBeLessThan(neutral.score);
  });
});

describe("computeStyleDrift", () => {
  it("ne détecte aucune dérive en dessous de deux réponses", () => {
    expect(computeStyleDrift([])).toEqual({ delta: 0, alternating: false });
    expect(computeStyleDrift([80])).toEqual({ delta: 0, alternating: false });
  });

  it("mesure l'écart entre le score le plus bas et le plus haut", () => {
    expect(computeStyleDrift([10, 45, 30]).delta).toBe(35);
  });

  it("signale l'alternance humain / machine (verdict HUMAIN_TRICHEUR)", () => {
    const drift = computeStyleDrift([8, 85, 12, 78]);
    expect(drift.alternating).toBe(true);
  });

  it("ne signale rien quand le style reste homogène", () => {
    expect(computeStyleDrift([70, 75, 80]).alternating).toBe(false);
    expect(computeStyleDrift([10, 15, 20]).alternating).toBe(false);
  });

  it("exige un écart au moins égal au seuil configuré", () => {
    const justBelow = STYLE_THRESHOLDS.driftDelta - 1;
    expect(computeStyleDrift([10, 10 + justBelow]).alternating).toBe(false);
    expect(computeStyleDrift([10, 10 + STYLE_THRESHOLDS.driftDelta]).alternating).toBe(true);
  });
});

describe("describeStyleScore", () => {
  it("qualifie les trois paliers", () => {
    expect(describeStyleScore(5)).toMatch(/humaine/);
    expect(describeStyleScore(STYLE_THRESHOLDS.suspicious)).toMatch(/lisse/);
    expect(describeStyleScore(STYLE_THRESHOLDS.machine)).toMatch(/machine/);
  });
});
