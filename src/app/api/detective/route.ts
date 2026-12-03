/**
 * Route API du module « L'Inspecteur » — unique point d'entrée serveur.
 *
 * Elle reste volontairement fine : limitation de débit, validation du corps,
 * délégation à `features/detective/server`, normalisation des erreurs.
 * Aucun détail technique ne fuit vers le client ; tout est journalisé ici.
 *
 * C'est le SEUL fichier du module qui utilise l'alias `@/…`. Si le projet
 * cible n'a pas l'alias `@/*` → `src/*`, il suffit de remplacer ces trois
 * imports par des chemins relatifs.
 */

import { NextResponse } from "next/server";

import { runInterrogationStep } from "@/features/detective/server/interrogation";
import { allowRequest, clientIpFrom } from "@/features/detective/server/rate-limit";
import { validateRequest } from "@/features/detective/server/validation";
import type { ErrorResponse } from "@/features/detective/types";

// Note : aucun `export const runtime` ni `export const dynamic` ici.
// Une route POST est déjà dynamique et s'exécute sous Node.js par défaut, et
// ces options sont refusées par Next 16 quand `cacheComponents` est activé.
// Les omettre rend le fichier portable quel que soit le réglage du projet hôte.

/** Construit une réponse d'erreur normalisée, toujours « en personnage ». */
function fail(code: ErrorResponse["code"], message: string, status: number): NextResponse {
  const body: ErrorResponse = { kind: "error", message, code };
  return NextResponse.json(body, { status });
}

export async function POST(request: Request): Promise<NextResponse> {
  // 1. Limitation de débit (voir les limites documentées dans rate-limit.ts).
  if (!allowRequest(clientIpFrom(request.headers))) {
    return fail(
      "rate_limited",
      "Doucement. Même un inspecteur a besoin de souffler entre deux questions.",
      429,
    );
  }

  // 2. Lecture du corps : un JSON malformé ne doit jamais faire planter la route.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("bad_request", "Je n'ai rien compris à ce que tu m'as envoyé.", 400);
  }

  // 3. Validation stricte : rôles, longueurs, nombre de tours, cohérence.
  const parsed = validateRequest(body);
  if (!parsed.ok) {
    console.warn("[detective] requête rejetée :", parsed.reason);
    return fail("bad_request", "Ce dossier est incomplet. Recommence depuis le début.", 400);
  }

  // 4. Exécution du tour.
  try {
    const result = await runInterrogationStep(parsed.value, request.signal);
    return NextResponse.json(result);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown";
    console.error("[detective] échec de l'appel Gemini :", code, error);

    if (code === "config") {
      return fail(
        "config",
        "Mon bureau est fermé : l'enquête n'est pas configurée côté serveur.",
        500,
      );
    }
    if (code === "rate_limited") {
      return fail(
        "rate_limited",
        "Mon informateur est débordé ce soir. Réessaie dans un instant.",
        429,
      );
    }
    return fail(
      "upstream",
      "Mon informateur ne répond plus… Réessaie dans un instant.",
      502,
    );
  }
}
