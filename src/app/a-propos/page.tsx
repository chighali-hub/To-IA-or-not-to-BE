/** Seconde page de la DÉMO — non copiée dans le projet principal. */

import styles from "../demo.module.css";

export default function AboutPage() {
  return (
    <article className={styles.body}>
      <h1 className={styles.title}>À propos de cette démo</h1>
      <p className={styles.lead}>
        Changez de page : le bouton flottant est toujours là, et une nouvelle partie
        démarre à chaque ouverture du panneau.
      </p>

      <p>
        Le bouton est monté une seule fois, dans le layout racine. C&apos;est la seule
        modification nécessaire côté interface pour intégrer le module à une application
        existante.
      </p>

      <p>
        Côté serveur, une unique route <code>POST /api/detective</code> fait le relais vers
        l&apos;API Gemini. La clé reste sur le serveur : elle n&apos;apparaît jamais dans le
        navigateur, et le module ne pose ni cookie ni stockage persistant.
      </p>
    </article>
  );
}
