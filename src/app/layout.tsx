/**
 * Layout de la DÉMO — ce fichier n'est pas copié dans le projet principal.
 *
 * Il ne montre qu'une chose : monter `<DetectiveLauncher />` une seule fois
 * dans le layout racine suffit pour que le bouton flottant apparaisse sur
 * TOUTES les pages de l'application.
 */

import type { Metadata } from "next";
import Link from "next/link";

import { DetectiveLauncher } from "@/features/detective";

import styles from "./demo.module.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "To IA or not to BE — démo de L'Inspecteur",
  description:
    "Site de démonstration neutre servant à tester le module d'interrogatoire « L'Inspecteur ».",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <div className={styles.shell}>
          <nav className={styles.nav}>
            <span className={styles.brand}>Agence Nocturne</span>
            <Link className={styles.link} href="/">
              Accueil
            </Link>
            <Link className={styles.link} href="/a-propos">
              À propos
            </Link>
          </nav>

          <main className={styles.main}>{children}</main>

          <footer className={styles.footer}>
            Démo locale — Nuit de l&apos;Info 2026, défi « To IA or not to BE ».
          </footer>
        </div>

        {/* ⬇️ LA ligne à reporter dans le layout du projet principal. */}
        <DetectiveLauncher />
      </body>
    </html>
  );
}
