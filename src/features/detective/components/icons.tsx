/**
 * Icônes SVG en ligne — aucune dépendance, aucune police d'icônes.
 * Toutes sont `aria-hidden` : le sens est porté par le libellé accessible
 * du bouton qui les contient.
 */

interface IconProps {
  /** Taille en pixels (carré). */
  size?: number;
  className?: string;
}

/** Loupe de détective, icône du bouton flottant. */
export function MagnifierIcon({ size = 24, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
      <path d="M8 8.5a2.5 2.5 0 0 1 2.5-2" opacity="0.6" />
    </svg>
  );
}

/** Chapeau de détective, avatar de l'Inspecteur. */
export function DetectiveHatIcon({ size = 24, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M7 11.5c0-3.6.9-6 5-6s5 2.4 5 6" />
      <path d="M2.5 14c2.6 1.6 6 2.4 9.5 2.4s6.9-.8 9.5-2.4" />
      <path d="M4.5 12.8c1.3-1 3.2-1.5 7.5-1.5s6.2.5 7.5 1.5" />
    </svg>
  );
}

/** Croix de fermeture. */
export function CloseIcon({ size = 18, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

/** Flèche d'envoi. */
export function SendIcon({ size = 18, className }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 12 20 4l-8 16-2.2-6.2z" />
    </svg>
  );
}
