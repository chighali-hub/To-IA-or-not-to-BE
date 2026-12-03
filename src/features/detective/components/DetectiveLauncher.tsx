"use client";

/**
 * Point d'entrée visuel du module : le bouton flottant et le panneau.
 *
 * C'est aussi la RACINE CSS : toutes les variables `--det-*` sont déclarées
 * sur ce conteneur, et le panneau en hérite. Aucun style global n'est posé.
 */

import { useCallback, useRef, useState } from "react";
import type { CSSProperties } from "react";

import { DEFAULT_Z_INDEX } from "../config";
import DetectivePanel from "./DetectivePanel";
import { MagnifierIcon } from "./icons";
import styles from "./DetectiveLauncher.module.css";

export interface DetectiveLauncherProps {
  /**
   * Chemin de la route API. À changer si `/api/detective` est déjà pris
   * dans le projet hôte.
   */
  apiPath?: string;
  /** Niveau d'empilement du bouton et du panneau. */
  zIndex?: number;
  /** Texte affiché à côté de la loupe (masqué sur mobile). */
  buttonLabel?: string;
}

export default function DetectiveLauncher({
  apiPath = "/api/detective",
  zIndex = DEFAULT_Z_INDEX,
  buttonLabel = "Suis-je une IA ?",
}: DetectiveLauncherProps) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  /** Ferme le panneau et rend le focus au bouton qui l'a ouvert. */
  const handleClose = useCallback(() => {
    setOpen(false);
    // Le focus doit revenir à son point de départ (exigence d'accessibilité).
    window.requestAnimationFrame(() => buttonRef.current?.focus());
  }, []);

  return (
    <div className={styles.root} style={{ "--det-z": zIndex } as CSSProperties}>
      <button
        ref={buttonRef}
        type="button"
        className={`${styles.launcher} ${open ? styles.launcherHidden : ""}`}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Ouvrir l'interrogatoire de l'Inspecteur"
      >
        <MagnifierIcon size={20} />
        <span className={styles.launcherText}>{buttonLabel}</span>
        <span className={styles.pulse} aria-hidden="true" />
      </button>

      {open && <DetectivePanel apiPath={apiPath} onClose={handleClose} />}
    </div>
  );
}
