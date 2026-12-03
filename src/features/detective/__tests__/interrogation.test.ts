/**
 * Tests d'intégration du moteur serveur, avec un faux Gemini.
 *
 * Objectif principal : vérifier que les bornes de tours sont imposées par le
 * CODE et non par le LLM, et que toute sortie aberrante du modèle est
 * rattrapée proprement.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_TURNS, MIN_TURNS } from "../config";
import { extractText } from "../server/gemini";
import { buildHeuristicVerdict, runInterrogationStep } from "../server/interrogation";
import { analyseStyle } from "../server/style-analysis";
import type { DetectiveRequest, WireEntry } from "../types";

/** Construit une réponse HTTP simulant l'Interactions API. */
function geminiOk(payload: unknown): Response {
  return new Response(JSON.stringify({ output_text: JSON.stringify(payload) }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

/** Installe un faux `fetch` qui renvoie toujours la même charge utile. */
function stubGemini(payload: unknown) {
  const spy = vi.fn(async () => geminiOk(payload));
  vi.stubGlobal("fetch", spy);
  return spy;
}

/** Transcription de `answers` réponses, terminée par le visiteur. */
function transcript(answers: number): WireEntry[] {
  const entries: WireEntry[] = [];
  for (let index = 0; index < answers; index += 1) {
    entries.push({ role: "detective", text: `Question ${index + 1} ?` });
    entries.push({ role: "visitor", text: `Réponse numéro ${index + 1}, tout à fait normale.` });
  }
  return entries;
}

/** Réplique valide par défaut du faux modèle. */
const VALID_TURN = { reply: "Intéressant. Et ensuite ?", suspicion: 62, readyForVerdict: false };

beforeEach(() => {
  process.env.GEMINI_API_KEY = "cle-de-test";
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.GEMINI_API_KEY;
});

describe("ouverture", () => {
  it("renvoie la question générée par le modèle", async () => {
    stubGemini({ reply: "Première question piège ?", suspicion: 50, readyForVerdict: false });
    const result = await runInterrogationStep({ phase: "intro", transcript: [] });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    expect(result.reply).toBe("Première question piège ?");
    expect(result.answersGiven).toBe(0);
    expect(result.mustConclude).toBe(false);
  });

  it("dégrade sur une réplique locale si l'API tombe en panne", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("boom", { status: 503 })));
    const result = await runInterrogationStep({ phase: "intro", transcript: [] });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    expect(result.reply.length).toBeGreaterThan(20);
  });

  it("laisse remonter une clé API manquante au lieu de la masquer", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(runInterrogationStep({ phase: "intro", transcript: [] })).rejects.toThrow(
      /GEMINI_API_KEY/,
    );
  });
});

describe("bornes de tours imposées par le code", () => {
  it("ignore un LLM qui veut conclure trop tôt", async () => {
    stubGemini({ ...VALID_TURN, readyForVerdict: true });
    const result = await runInterrogationStep({
      phase: "turn",
      transcript: transcript(MIN_TURNS - 1),
    });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    // Le modèle a dit « oui » ; le code dit « non, pas avant 5 réponses ».
    expect(result.mustConclude).toBe(false);
    expect(result.readyForVerdict).toBe(false);
  });

  it("suit le LLM dès le minimum atteint", async () => {
    stubGemini({ ...VALID_TURN, readyForVerdict: true });
    const result = await runInterrogationStep({
      phase: "turn",
      transcript: transcript(MIN_TURNS),
    });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    expect(result.mustConclude).toBe(true);
  });

  it("force la conclusion au plafond, sans même appeler le modèle", async () => {
    const spy = stubGemini({ ...VALID_TURN, readyForVerdict: false });
    const result = await runInterrogationStep({
      phase: "turn",
      transcript: transcript(MAX_TURNS),
    });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    expect(result.mustConclude).toBe(true);
    expect(result.answersGiven).toBe(MAX_TURNS);
    // Aucun appel réseau : la borne est purement locale.
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("indices renvoyés au client", () => {
  it("joint les indices de la dernière réponse du visiteur", async () => {
    stubGemini(VALID_TURN);
    const payload: DetectiveRequest = {
      phase: "turn",
      transcript: [
        { role: "detective", text: "Un souvenir d'enfance ?" },
        {
          role: "visitor",
          text: "Il est important de noter que ce souvenir reste subjectif — et nuancé.",
          behavior: {
            pasteCount: 1,
            pastedChars: 70,
            pastedRatio: 1,
            typingMs: 800,
            charsPerSecond: 87,
            keystrokes: 0,
            corrections: 0,
            superhumanSpeed: true,
            finalLength: 70,
          },
        },
      ],
    };

    const result = await runInterrogationStep(payload);
    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;

    const labels = result.evidence.map((chip) => chip.label).join(" | ");
    expect(labels).toMatch(/collé/);
    expect(labels).toMatch(/style \d+\/100/);
    expect(result.evidence.some((chip) => chip.tone === "alert")).toBe(true);
  });

  it("borne le niveau de soupçon renvoyé par le modèle", async () => {
    stubGemini({ reply: "Hm.", suspicion: 9999, readyForVerdict: false });
    const result = await runInterrogationStep({ phase: "turn", transcript: transcript(2) });

    expect(result.kind).toBe("reply");
    if (result.kind !== "reply") return;
    expect(result.suspicion).toBe(100);
  });
});

describe("verdict", () => {
  const SOUND_VERDICT = {
    verdict: "HUMAIN_TRICHEUR",
    confidence: 78,
    headline: "Un humain, mais pas tout seul.",
    arguments: ["Argument un.", "Argument deux.", "Argument trois."],
    suspectAnswers: [2, 4],
    closingLine: "Dossier clos.",
  };

  it("transmet un verdict bien formé", async () => {
    stubGemini(SOUND_VERDICT);
    const result = await runInterrogationStep({
      phase: "verdict",
      transcript: transcript(MAX_TURNS),
    });

    expect(result.kind).toBe("verdict");
    if (result.kind !== "verdict") return;
    expect(result.verdict.verdict).toBe("HUMAIN_TRICHEUR");
    expect(result.verdict.confidence).toBe(78);
    expect(result.verdict.suspectAnswers).toEqual([2, 4]);
  });

  it("écarte les numéros de réponses hors de la partie", async () => {
    stubGemini({ ...SOUND_VERDICT, suspectAnswers: [1, 99, -3, 2, 2] });
    const result = await runInterrogationStep({ phase: "verdict", transcript: transcript(5) });

    expect(result.kind).toBe("verdict");
    if (result.kind !== "verdict") return;
    // Dédoublonné, trié, et borné au nombre réel de réponses.
    expect(result.verdict.suspectAnswers).toEqual([1, 2]);
  });

  it("corrige un verdict inventé et une confiance hors bornes", async () => {
    stubGemini({ ...SOUND_VERDICT, verdict: "CYBORG", confidence: 450 });
    const result = await runInterrogationStep({ phase: "verdict", transcript: transcript(5) });

    expect(result.kind).toBe("verdict");
    if (result.kind !== "verdict") return;
    expect(["HUMAIN", "IA", "HUMAIN_TRICHEUR"]).toContain(result.verdict.verdict);
    expect(result.verdict.confidence).toBeLessThanOrEqual(100);
  });

  it("retente une fois puis bascule sur le verdict heuristique", async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ output_text: "pas du json" })));
    vi.stubGlobal("fetch", spy);

    const result = await runInterrogationStep({ phase: "verdict", transcript: transcript(5) });

    expect(result.kind).toBe("verdict");
    if (result.kind !== "verdict") return;
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.verdict.arguments.length).toBeGreaterThanOrEqual(3);
  });

  it("termine toujours la partie, même si Gemini est injoignable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    const result = await runInterrogationStep({ phase: "verdict", transcript: transcript(6) });

    expect(result.kind).toBe("verdict");
    if (result.kind !== "verdict") return;
    expect(result.verdict.closingLine.length).toBeGreaterThan(0);
  });
});

describe("buildHeuristicVerdict", () => {
  it("conclut HUMAIN sur des réponses naturelles", () => {
    const analyses = ["jsp trop mdr", "bah ouais carrément 😄", "ch'ais pas en vrai"].map(
      analyseStyle,
    );
    expect(buildHeuristicVerdict(analyses).verdict).toBe("HUMAIN");
  });

  it("conclut IA sur des réponses uniformément « machine »", () => {
    const machine =
      "Il est important de noter que ce point mérite nuance — en conclusion, " +
      "n'hésitez pas à préciser votre demande.";
    const analyses = [machine, machine, machine].map(analyseStyle);
    expect(buildHeuristicVerdict(analyses).verdict).toBe("IA");
  });

  it("conclut HUMAIN_TRICHEUR quand le style alterne", () => {
    const machine =
      "Il est important de noter que ce point mérite nuance — en conclusion, " +
      "n'hésitez pas à préciser votre demande.";
    const analyses = ["jsp mdr", machine, "bah ouais 😅", machine].map(analyseStyle);
    const verdict = buildHeuristicVerdict(analyses);
    expect(verdict.verdict).toBe("HUMAIN_TRICHEUR");
    expect(verdict.suspectAnswers).toEqual([2, 4]);
  });

  it("reste dans les bornes attendues", () => {
    const verdict = buildHeuristicVerdict([analyseStyle("bonjour")]);
    expect(verdict.confidence).toBeGreaterThanOrEqual(0);
    expect(verdict.confidence).toBeLessThanOrEqual(100);
    expect(verdict.arguments.length).toBeGreaterThanOrEqual(3);
    expect(verdict.arguments.length).toBeLessThanOrEqual(5);
  });
});

describe("extractText — tolérance aux formes de réponse", () => {
  it("lit le raccourci output_text", () => {
    expect(extractText({ output_text: "bonjour" })).toBe("bonjour");
  });

  it("lit la dernière étape model_output de l'Interactions API", () => {
    const payload = {
      steps: [
        { type: "user_input", content: [{ type: "text", text: "question" }] },
        { type: "model_output", content: [{ type: "text", text: "ré" }, { type: "text", text: "ponse" }] },
      ],
    };
    expect(extractText(payload)).toBe("réponse");
  });

  it("lit une réponse imbriquée sous `interaction`", () => {
    expect(extractText({ interaction: { output_text: "niché" } })).toBe("niché");
  });

  it("lit l'ancienne forme candidates/parts", () => {
    const legacy = { candidates: [{ content: { parts: [{ text: "ancien format" }] } }] };
    expect(extractText(legacy)).toBe("ancien format");
  });

  it("renvoie une chaîne vide sur une forme inconnue", () => {
    expect(extractText({ autre: 1 })).toBe("");
    expect(extractText(null)).toBe("");
    expect(extractText("texte")).toBe("");
  });
});
