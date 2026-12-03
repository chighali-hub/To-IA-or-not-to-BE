/**
 * Limitation de débit minimaliste, en mémoire, par adresse IP.
 *
 * ⚠️ Limite connue : la mémoire n'est pas partagée entre les instances
 * serverless (Vercel, Lambda…). Chaque instance applique donc son propre
 * compteur. C'est suffisant pour une démo et pour amortir les rafales, mais
 * ce n'est PAS une protection anti-abus sérieuse : pour cela il faudrait un
 * stockage partagé (Redis, Upstash, Vercel KV).
 */

import { RATE_LIMIT } from "../config";

/** Horodatages des requêtes récentes, par IP. */
const hits = new Map<string, number[]>();

/** Taille au-delà de laquelle on purge les IP inactives. */
const MAX_TRACKED_IPS = 10_000;

/** Supprime les entrées dont toutes les requêtes sont sorties de la fenêtre. */
function purgeStale(now: number): void {
  for (const [ip, timestamps] of hits) {
    if (timestamps.every((time) => now - time >= RATE_LIMIT.windowMs)) {
      hits.delete(ip);
    }
  }
}

/**
 * Enregistre une requête et indique si elle est autorisée.
 *
 * @param ip identifiant de l'appelant (IP, ou "unknown")
 * @returns `true` si la requête passe, `false` si le quota est dépassé
 */
export function allowRequest(ip: string): boolean {
  const now = Date.now();

  if (hits.size > MAX_TRACKED_IPS) purgeStale(now);

  const recent = (hits.get(ip) ?? []).filter((time) => now - time < RATE_LIMIT.windowMs);

  if (recent.length >= RATE_LIMIT.maxRequests) {
    hits.set(ip, recent);
    return false;
  }

  recent.push(now);
  hits.set(ip, recent);
  return true;
}

/** Réinitialise les compteurs — réservé aux tests. */
export function resetRateLimit(): void {
  hits.clear();
}

/** Extrait une IP exploitable des en-têtes de la requête. */
export function clientIpFrom(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
