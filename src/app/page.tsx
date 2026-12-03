/** Page d'accueil de la DÉMO — non copiée dans le projet principal. */

import styles from "./demo.module.css";

export default function HomePage() {
  return (
    <article className={styles.body}>
      <h1 className={styles.title}>Un site parfaitement ordinaire</h1>
      <p className={styles.lead}>
        Cette page ne sert qu&apos;à une chose : prouver que le module s&apos;intègre dans
        n&apos;importe quelle application sans rien casser.
      </p>

      <p>
        Le contenu que vous lisez est volontairement neutre. Aucune feuille de style
        globale, aucune variable CSS et aucun composant de cette page n&apos;est partagé
        avec « L&apos;Inspecteur » : le module apporte ses propres CSS Modules et déclare
        toutes ses variables sur sa racine.
      </p>

      <p>
        En bas à droite, un bouton flottant attend. Derrière, un détective numérique est
        persuadé que vous êtes une intelligence artificielle déguisée en visiteur. Il vous
        posera entre cinq et huit questions, observera vos collages et votre vitesse de
        frappe, puis rendra un verdict argumenté.
      </p>

      <div className={styles.callout}>
        <strong>À tester :</strong> répondez normalement sur une partie, puis collez une
        réponse rédigée par une IA sur une autre. L&apos;Inspecteur est censé repérer
        l&apos;alternance et prononcer le verdict « humain assisté ».
      </div>
    </article>
  );
}
