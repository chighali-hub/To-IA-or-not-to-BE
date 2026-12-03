/**
 * Appel de l'API Gemini en REST pur (`fetch` natif, aucun SDK).
 *
 * ⚠️ Fichier strictement serveur : il lit `GEMINI_API_KEY`, qui ne doit
 * jamais atteindre le navigateur.
 *
 * Surface utilisée : l'« Interactions API », celle que documente aujourd'hui
 * Google (POST /v1beta/interactions, en-têtes x-goog-api-key + Api-Revision,
 * corps en snake_case, sortie structurée via `response_format`).
 * Un repli sur l'ancienne surface `:generateContent` est conservé pour les
 * clés ou projets encore servis par l'ancien point d'entrée.
 */

import { DEFAULT_GEMINI_MODEL, GEMINI_TIMEOUT_MS } from "../config";

/** Racine de l'API générative de Google. */
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta";

/** Révision d'API exigée par les exemples REST officiels. */
const API_REVISION = "2026-05-20";

/**
 * Niveau de réflexion. « low » est le seul palier accepté par TOUS les
 * modèles actuels (les paliers « minimal » et « xhigh » ne le sont pas),
 * ce qui garde `GEMINI_MODEL` librement configurable.
 */
const THINKING_LEVEL = "low";

/** Plafond de tokens produits (réflexion + sortie comprises). */
const MAX_OUTPUT_TOKENS = 1600;

/** Catégories d'erreur exposées à la route, sans détail technique. */
export type GeminiErrorCode = "config" | "rate_limited" | "upstream" | "invalid_output";

/** Erreur normalisée remontée par ce module. */
export class GeminiError extends Error {
  readonly code: GeminiErrorCode;

  constructor(code: GeminiErrorCode, message: string) {
    super(message);
    this.name = "GeminiError";
    this.code = code;
  }
}

/** Options d'un appel structuré. */
export interface GenerateJsonOptions {
  /** Prompt système (persona et règles). */
  system: string;
  /** Contenu de l'échange, déjà balisé. */
  input: string;
  /** Schéma JSON attendu en sortie. */
  schema: unknown;
  /** Signal d'annulation du client (fermeture du panneau, abandon). */
  signal?: AbortSignal;
}

/** Lit la configuration d'environnement au moment de l'appel. */
function readConfig(): { apiKey: string; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiError(
      "config",
      "GEMINI_API_KEY est absente de l'environnement : impossible d'appeler Gemini.",
    );
  }
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
}

/** Combine le délai d'attente et l'éventuel signal d'annulation du client. */
function buildSignal(external: AbortSignal | undefined): AbortSignal {
  const timeout = AbortSignal.timeout(GEMINI_TIMEOUT_MS);
  return external ? AbortSignal.any([timeout, external]) : timeout;
}

/** Transforme un code HTTP en erreur exploitable. */
function errorFromStatus(status: number, body: string): GeminiError {
  const extract = body.slice(0, 500);
  if (status === 429) {
    return new GeminiError("rate_limited", `Quota Gemini dépassé (429) : ${extract}`);
  }
  if (status === 401 || status === 403) {
    return new GeminiError("config", `Clé Gemini refusée (${status}) : ${extract}`);
  }
  if (status === 400) {
    return new GeminiError("upstream", `Requête Gemini rejetée (400) : ${extract}`);
  }
  return new GeminiError("upstream", `Gemini a répondu ${status} : ${extract}`);
}

/** Vrai si la valeur est un objet exploitable. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Concatène les fragments textuels d'un tableau `content`. */
function textFromContent(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (isRecord(part) && typeof part.text === "string" ? part.text : ""))
    .join("");
}

/**
 * Extrait le texte produit, quelle que soit la forme exacte de la réponse.
 *
 * La documentation n'expose pas le corps JSON brut d'une réponse
 * non-streamée ; on accepte donc les formes connues, de la plus récente à la
 * plus ancienne, plutôt que de parier sur une seule.
 */
export function extractText(payload: unknown): string {
  if (!isRecord(payload)) return "";

  // Forme 1 : raccourci `output_text`.
  if (typeof payload.output_text === "string" && payload.output_text.length > 0) {
    return payload.output_text;
  }

  // Forme 2 : Interactions API — dernière étape `model_output`.
  if (Array.isArray(payload.steps)) {
    const steps = payload.steps.filter(isRecord);
    const outputs = steps.filter((step) => step.type === "model_output");
    const chosen = outputs.length > 0 ? outputs[outputs.length - 1] : steps[steps.length - 1];
    const text = chosen ? textFromContent(chosen.content) : "";
    if (text.length > 0) return text;
  }

  // Forme 3 : réponse imbriquée sous `interaction`.
  if (isRecord(payload.interaction)) {
    const nested = extractText(payload.interaction);
    if (nested.length > 0) return nested;
  }

  // Forme 4 : ancienne surface `:generateContent`.
  if (Array.isArray(payload.candidates)) {
    const first = payload.candidates.find(isRecord);
    if (first && isRecord(first.content)) {
      const text = textFromContent(first.content.parts);
      if (text.length > 0) return text;
    }
  }

  return "";
}

/** Corps de requête pour l'Interactions API. */
function interactionsBody(options: GenerateJsonOptions, model: string): string {
  return JSON.stringify({
    model,
    system_instruction: options.system,
    input: options.input,
    generation_config: {
      thinking_level: THINKING_LEVEL,
      max_output_tokens: MAX_OUTPUT_TOKENS,
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: options.schema,
    },
    store: false,
  });
}

/** Corps de requête pour l'ancienne surface `:generateContent`. */
function generateContentBody(options: GenerateJsonOptions): string {
  return JSON.stringify({
    systemInstruction: { parts: [{ text: options.system }] },
    contents: [{ role: "user", parts: [{ text: options.input }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: options.schema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  });
}

/** Envoie une requête et renvoie le texte produit, ou lève une GeminiError. */
async function postJson(url: string, apiKey: string, body: string, signal: AbortSignal) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "Content-Type": "application/json",
      "Api-Revision": API_REVISION,
    },
    body,
    signal,
    cache: "no-store",
  });

  const raw = await response.text();
  if (!response.ok) {
    throw errorFromStatus(response.status, raw);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new GeminiError("upstream", "Réponse Gemini illisible (JSON invalide).");
  }

  return extractText(payload);
}

/** Exécute l'appel, avec repli sur l'ancienne surface si la nouvelle est absente. */
async function requestText(options: GenerateJsonOptions): Promise<string> {
  const { apiKey, model } = readConfig();
  const signal = buildSignal(options.signal);

  try {
    return await postJson(
      `${API_ROOT}/interactions`,
      apiKey,
      interactionsBody(options, model),
      signal,
    );
  } catch (error) {
    const endpointMissing =
      error instanceof GeminiError &&
      error.code === "upstream" &&
      error.message.includes("404");
    if (!endpointMissing) throw error;

    // Le projet est encore servi par l'ancien point d'entrée.
    console.warn("[detective] /interactions indisponible, repli sur :generateContent");
    return postJson(
      `${API_ROOT}/models/${encodeURIComponent(model)}:generateContent`,
      apiKey,
      generateContentBody(options),
      signal,
    );
  }
}

/** Retire un éventuel encadrement en bloc de code markdown. */
function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) return trimmed;
  return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
}

/**
 * Isole le premier objet JSON complet du texte.
 * Utile si le modèle préfixe sa sortie malgré la consigne.
 */
function extractJsonObject(text: string): string {
  const cleaned = stripCodeFence(text);
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return cleaned;
  return cleaned.slice(start, end + 1);
}

/**
 * Appelle Gemini et renvoie l'objet JSON produit.
 *
 * En cas de JSON invalide, une seule nouvelle tentative est faite avec une
 * consigne renforcée ; au-delà, l'appelant doit prévoir un repli local.
 */
export async function generateJson(options: GenerateJsonOptions): Promise<unknown> {
  const attempts: string[] = [
    options.input,
    `${options.input}\n\nATTENTION : ta réponse précédente n'était pas un JSON valide. ` +
      "Renvoie UNIQUEMENT l'objet JSON conforme au schéma, sans aucun texte autour.",
  ];

  let lastError: GeminiError | undefined;

  for (const input of attempts) {
    const text = await requestText({ ...options, input });
    if (text.trim().length === 0) {
      lastError = new GeminiError("invalid_output", "Gemini a renvoyé une réponse vide.");
      continue;
    }
    try {
      return JSON.parse(extractJsonObject(text)) as unknown;
    } catch {
      lastError = new GeminiError("invalid_output", "Gemini n'a pas renvoyé un JSON exploitable.");
    }
  }

  throw lastError ?? new GeminiError("invalid_output", "Gemini n'a produit aucun résultat.");
}
