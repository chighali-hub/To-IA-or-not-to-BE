# 🕵️ L'Inspecteur — défi « To IA or not to BE »

Module autonome, isolé et portable pour la **Nuit de l'Info 2026**.
Un détective numérique interroge vos visiteurs et tente de démasquer ceux qui
laissent une IA répondre à leur place.

> Défi proposé par **Deliwrapp & Co**, apporté par **CESI École d'Ingénieurs Lyon**.
> Thème : IA chatbot.

---

## 1. Le défi

> *Une IA vous interroge. Elle vous soupçonne d'être une IA. À vous de lui faire
> changer d'avis.*

C'est un **test de Turing inversé**. Dans le test original, une machine essaie de
se faire passer pour un humain. Ici, c'est l'humain qui doit prouver son humanité
à une machine — et il a le droit de tricher en faisant rédiger ses réponses par
une IA.

### Règles implémentées

| Règle | Mise en œuvre |
|---|---|
| Interrogatoire court | **5 à 8 réponses** du visiteur |
| Conclusion automatique | Forcée à la 8ᵉ réponse, possible dès la 5ᵉ si le détective est fixé |
| Verdict argumenté | 3 à 5 arguments, chacun appuyé sur une réponse ou un indice précis |
| Sortie à tout moment | Bouton « Quitter l'interrogatoire » + touche <kbd>Échap</kbd> |
| Ton | Soupçonneux, taquin, pince-sans-rire — **jamais** d'attaque personnelle |
| Langue | Français, interface et détective |

Les bornes 5/8 sont imposées par le **code**, pas par le LLM : celui-ci peut
seulement *proposer* de conclure via un drapeau `readyForVerdict`, que le serveur
accepte ou refuse.

---

## 2. Fonctionnalités

### Trois verdicts possibles

| Verdict | Signification | Signature recherchée |
|---|---|---|
| 🟢 **HUMAIN** | Réponses spontanées | Imperfections, détails vécus, opinions risquées |
| 🔴 **IA** | Machine du début à la fin | Style lisse et constant, contenu équilibré et impersonnel |
| 🟠 **HUMAIN_TRICHEUR** | Humain ayant délégué *une partie* de ses réponses | Le style **alterne** nettement d'une réponse à l'autre |

Le troisième verdict est le plus intéressant : il repose sur la comparaison des
réponses entre elles, pas sur leur analyse isolée.

### Indices comportementaux (mesurés dans le navigateur)

Mesurés par [`useTypingSignals.ts`](src/features/detective/hooks/useTypingSignals.ts) :

- **Collage** : nombre d'événements `paste`, proportion du texte final issue d'un collage.
- **Vitesse de frappe** : délai entre la première frappe et l'envoi, caractères par
  seconde, drapeau « vitesse surhumaine » (> 25 car/s sur un texte d'au moins
  40 caractères, ou un texte long apparu en moins de 400 ms).
- **Frappes vs longueur finale** et **nombre de corrections** (<kbd>Backspace</kbd> / <kbd>Suppr</kbd>).
  Zéro correction sur une réponse longue est un signal en soi.

> ⚠️ Ces indices viennent du client : ils sont **bornés** côté serveur et traités
> comme des présomptions, jamais comme des preuves.

### Indices stylistiques (calculés côté serveur)

Calculés par [`style-analysis.ts`](src/features/detective/server/style-analysis.ts),
**jamais** transmis par le client. Score heuristique **0-100** (0 = très humain,
100 = très « machine ») plus une liste d'indices lisibles.

Marqueurs « machine » : listes à puces ou numérotées, mise en forme markdown,
tiret cadratin `—`, phrases longues et de longueurs uniformes, ponctuation et
majuscules parfaites, connecteurs logiques soutenus accumulés, énumérations
rédigées, longueur anormale, et une quinzaine de **tournures typiques d'IA en
français** (« En tant que… », « Il est important de noter », « N'hésitez pas »,
« En conclusion », « Il convient de noter »…).

Marqueurs « humain », qui font *baisser* le score : emoji, argot et abréviations
(`jsp`, `mdr`, `bcp`…), élisions orales (« j'sais », « y'a »), lettres étirées
(« ouiii »), ponctuation expressive (`!!`, `…`), début en minuscule, réponse
courte sans ponctuation finale.

### Exploitation par le détective

Les indices sont injectés dans le prompt entre crochets, comme des pièces à
conviction, et le détective s'en sert dans ses répliques :

> « Tu as collé ça en huit dixièmes de seconde. Tes doigts vont bien ? »

Une ligne de synthèse compare les scores d'une réponse à l'autre
(`ÉVOLUTION DU STYLE — scores successifs : 12 → 78 → 9 → 81`), ce qui rend le
verdict `HUMAIN_TRICHEUR` possible.

### Design

Ambiance « dossier d'enquête / film noir » : thème sombre, accent ambre, panneau
glissant depuis la droite, jauge de soupçon animée, puces d'indices avec
infobulles, carte de verdict avec tampon coloré. Accessible (WCAG AA, dialogue
modal, piège de focus, `aria-live`), responsive, et respectueux de
`prefers-reduced-motion`.

---

## 3. Architecture

```
src/
├── app/
│   ├── api/detective/route.ts     🟥 BACKEND — unique route serveur
│   ├── layout.tsx                 ⬜ démo (monte le lanceur)
│   ├── page.tsx                   ⬜ démo
│   ├── a-propos/page.tsx          ⬜ démo (2ᵉ page)
│   ├── demo.module.css            ⬜ démo
│   └── globals.css                ⬜ démo
└── features/detective/            🟦 MODULE — tout est ici
    ├── index.ts                   Export public : DetectiveLauncher + types
    ├── types.ts                   Types partagés client/serveur
    ├── config.ts                  MIN_TURNS, MAX_TURNS, limites, seuils
    ├── turn-rules.ts              Bornes de la partie (logique pure)
    ├── evidence.ts                Construction des puces d'indices
    ├── components/
    │   ├── DetectiveLauncher.tsx  Bouton flottant + racine CSS (variables --det-)
    │   ├── DetectivePanel.tsx     Panneau, accessibilité, Échap, piège de focus
    │   ├── MessageBubble.tsx      Bulles + indicateur « écrit… »
    │   ├── EvidenceChips.tsx      Puces d'indices avec infobulles
    │   ├── SuspicionMeter.tsx     Jauge de soupçon
    │   ├── VerdictCard.tsx        Carte de verdict finale
    │   ├── icons.tsx              SVG en ligne (aucune dépendance)
    │   └── *.module.css           CSS Modules
    ├── hooks/
    │   ├── useInterrogation.ts    Machine à états de la partie
    │   └── useTypingSignals.ts    Mesures paste / vitesse / corrections
    ├── server/                    ⚠️ Jamais importé par un composant client
    │   ├── prompt.ts              Persona, règles, schémas JSON
    │   ├── gemini.ts              Appel REST, timeout, erreurs
    │   ├── interrogation.ts       Orchestration, bornes, garde-fous
    │   ├── style-analysis.ts      Heuristiques stylistiques (fonctions pures)
    │   ├── validation.ts          Validation du corps de requête
    │   └── rate-limit.ts          Limitation de débit en mémoire
    └── __tests__/                 ⬜ tests (non copiés)
```

### Flux d'un tour

```
┌───────────┐  POST /api/detective        ┌─────────────────┐
│ Navigateur│  { phase, transcript[] }    │  route.ts       │
│           │ ──────────────────────────► │  (serveur)      │
│ Indices   │                             │                 │
│ de frappe │                             │ 1. rate limit   │
└───────────┘                             │ 2. validation   │
      ▲                                   │ 3. analyse      │
      │                                   │    stylistique  │
      │                                   └────────┬────────┘
      │                                            │ x-goog-api-key
      │                                            ▼
      │                                   ┌─────────────────┐
      │   { reply, suspicion, evidence }  │  Gemini API     │
      └─────────────────────────────────  │  (Google)       │
                                          └─────────────────┘
```

**Pourquoi la clé reste côté serveur.** `GEMINI_API_KEY` n'est lue que dans
`server/gemini.ts`, exécuté sur le serveur. Elle n'a **pas** le préfixe
`NEXT_PUBLIC_`, donc Next.js ne l'inclut jamais dans le bundle navigateur. Le
client ne connaît que le chemin `/api/detective`. Une clé exposée côté navigateur
serait extraite en quelques secondes et consommerait votre quota.

**Le serveur est sans état.** Aucune session, aucun cookie, aucune donnée
persistée. Le client renvoie la transcription complète à chaque appel, et le
serveur **revalide tout** : nombre de tours, longueurs, rôles, structure, et
recalcule les indices stylistiques lui-même.

### L'API Gemini utilisée

Le module appelle l'**Interactions API**, la surface REST que documente
aujourd'hui Google :

```
POST https://generativelanguage.googleapis.com/v1beta/interactions
x-goog-api-key: <clé>
Content-Type: application/json
Api-Revision: 2026-05-20
```

Corps : `model`, `system_instruction`, `input`, `generation_config`
(`thinking_level: "low"`, `max_output_tokens`), et `response_format` avec un
schéma JSON pour la sortie structurée. Appel en **`fetch` natif, sans aucun SDK**
ni dépendance runtime ajoutée.

Si ce point d'entrée renvoie `404`, le module bascule automatiquement sur
l'ancienne surface `:generateContent` (`systemInstruction` / `contents` /
`generationConfig.responseSchema`). L'extraction du texte accepte les quatre
formes de réponse connues.

> `thinking_level` est réglé sur `"low"` et non `"minimal"` : c'est le seul
> palier accepté par **tous** les modèles actuels, ce qui laisse `GEMINI_MODEL`
> librement configurable.

---

## 4. Installation et test en local

### a. Obtenir une clé Gemini gratuite

1. Ouvrez **<https://aistudio.google.com/apikey>**
2. Connectez-vous avec un compte Google, puis **« Create API key »**
3. Copiez la clé (elle commence par `AIza…`)

### b. Configurer le projet

```bash
cp .env.example .env.local
# puis éditez .env.local et collez votre clé
```

```dotenv
GEMINI_API_KEY=AIza...
# GEMINI_MODEL=gemini-3.5-flash-lite   # optionnel
```

`.env.local` est déjà ignoré par git. **Ne commitez jamais votre clé.**

### c. Lancer

```bash
npm install
npm run dev
```

Ouvrez <http://localhost:3000> et cliquez sur le bouton **« Suis-je une IA ? »**
en bas à droite.

### d. Vérifier

```bash
npx tsc --noEmit   # types
npm run lint       # ESLint
npm test           # tests unitaires et d'intégration
npm run build      # build de production
```

---

## 5. Guide d'intégration dans le projet principal

> **C'est la section importante.** Le module a été conçu pour être copié tel quel.

### 5.1 Prérequis du projet cible

| Prérequis | Attendu | Si ce n'est pas le cas |
|---|---|---|
| Next.js | **App Router** (dossier `app/`) | Le Pages Router n'est pas supporté : la route devrait être réécrite en `pages/api/`. |
| React | **19+** (18 fonctionne aussi) | Aucun hook exotique n'est utilisé. |
| TypeScript | Recommandé, `strict` supporté | — |
| Alias | `@/*` → `src/*` | Voir § 5.4 : trois imports à changer dans `route.ts`. |
| Styles | Aucun prérequis | Le module n'utilise que des CSS Modules. Tailwind ou non, peu importe. |

### 5.2 Fichiers à copier

**🟦 Frontend — le module complet**

Copiez le dossier entier :

```
src/features/detective/   →   <projet-cible>/src/features/detective/
```

… **sauf** le sous-dossier `__tests__/`, qui est optionnel.

**🟥 Backend — un seul fichier**

```
src/app/api/detective/route.ts   →   <projet-cible>/src/app/api/detective/route.ts
```

**En une commande**, depuis la racine de ce dépôt :

```bash
CIBLE=../chemin/vers/le-projet-principal

mkdir -p "$CIBLE/src/features" "$CIBLE/src/app/api/detective"
cp -r src/features/detective "$CIBLE/src/features/"
rm -rf "$CIBLE/src/features/detective/__tests__"
cp src/app/api/detective/route.ts "$CIBLE/src/app/api/detective/route.ts"
```

### 5.3 Ce qu'il ne faut PAS copier

| Fichier | Pourquoi |
|---|---|
| `src/app/layout.tsx`, `page.tsx`, `a-propos/` | Faux site de démo — écraserait vos pages. |
| `src/app/globals.css`, `src/app/demo.module.css` | Styles de la démo uniquement. |
| `src/features/detective/__tests__/` | Tests ; inutiles en production. |
| `vitest.config.mts`, `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs` | Configuration de ce dépôt. |
| `public/` | Logos du scaffold. |

> **Aucune dépendance npm à ajouter.** Le module n'utilise que `react`, `next` et
> `fetch` natif. Pas de SDK Google, pas de librairie UI, pas d'icônes externes.

### 5.4 Si le projet cible n'a pas l'alias `@/*`

Seul `route.ts` utilise l'alias. Remplacez ses trois imports par des chemins
relatifs :

```diff
- import { runInterrogationStep } from "@/features/detective/server/interrogation";
- import { allowRequest, clientIpFrom } from "@/features/detective/server/rate-limit";
- import { validateRequest } from "@/features/detective/server/validation";
- import type { ErrorResponse } from "@/features/detective/types";
+ import { runInterrogationStep } from "../../../features/detective/server/interrogation";
+ import { allowRequest, clientIpFrom } from "../../../features/detective/server/rate-limit";
+ import { validateRequest } from "../../../features/detective/server/validation";
+ import type { ErrorResponse } from "../../../features/detective/types";
```

Ajustez le nombre de `../` selon l'emplacement réel de la route. **À l'intérieur
du module, tous les imports sont déjà relatifs** : rien d'autre à changer.

### 5.5 Variables d'environnement

**⚙️ En local** — dans le `.env.local` du projet cible :

```dotenv
GEMINI_API_KEY=AIza...
# GEMINI_MODEL=gemini-3.5-flash-lite
```

**⚙️ Sur Vercel** — *Project → Settings → Environment Variables* :

| Nom | Valeur | Environnements |
|---|---|---|
| `GEMINI_API_KEY` | votre clé | Production, Preview, Development |
| `GEMINI_MODEL` | *(optionnel)* `gemini-3.5-flash-lite` | idem |

Puis **redéployez** : les variables ne sont prises en compte qu'au déploiement
suivant. Sur Netlify, Railway ou Render, la procédure est équivalente.

> Ne cochez **jamais** « expose to browser », et n'ajoutez pas le préfixe
> `NEXT_PUBLIC_`.

### 5.6 🔌 La ligne à ajouter dans `layout.tsx`

Dans le layout racine du projet cible (`src/app/layout.tsx`), montez le composant
**une seule fois**, à l'intérieur de `<body>` :

```tsx
import { DetectiveLauncher } from "@/features/detective";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <DetectiveLauncher />   {/* ⬅️ la seule ligne à ajouter */}
      </body>
    </html>
  );
}
```

Le bouton flottant apparaît alors sur **toutes** les pages.

Props optionnelles :

```tsx
<DetectiveLauncher
  apiPath="/api/detective"        // si vous avez déplacé la route
  zIndex={2147483000}             // si conflit d'empilement
  buttonLabel="Suis-je une IA ?"  // texte du bouton (masqué sur mobile)
/>
```

### 5.7 ✅ Checklist après intégration

1. `npx tsc --noEmit` passe.
2. `npm run build` passe.
3. Le bouton ambre est visible en bas à droite, **sur plusieurs pages**.
4. Le panneau s'ouvre et l'Inspecteur pose une première question (≈ 1 à 3 s).
5. Envoyer une réponse déclenche une relance qui **rebondit sur son contenu**.
6. Des puces d'indices apparaissent sous vos réponses.
7. Collez un texte : la puce « 📋 collé » apparaît et le détective le relève.
8. Après 8 réponses, le verdict tombe **automatiquement**.
9. <kbd>Échap</kbd> affiche la réplique d'adieu puis ferme le panneau.
10. Onglet *Réseau* : aucune requête vers `googleapis.com` depuis le navigateur.
11. Chercher `AIza` dans les sources du navigateur ne donne **rien**.

### 5.8 Résolution des problèmes courants

| Symptôme | Cause | Solution |
|---|---|---|
| **« Mon bureau est fermé… » (500)** | `GEMINI_API_KEY` absente ou non chargée | Vérifiez `.env.local` à la **racine** du projet, puis **redémarrez** `npm run dev`. Sur Vercel : redéployez après avoir ajouté la variable. |
| **Conflit de route `/api/detective`** | Une route du même nom existe déjà | Renommez le dossier (ex. `src/app/api/inspecteur/route.ts`) et passez `apiPath="/api/inspecteur"` au composant. |
| **`Cannot find module '@/features/detective'`** | Alias absent | Ajoutez `"paths": { "@/*": ["./src/*"] }` dans `tsconfig.json`, ou utilisez des imports relatifs (§ 5.4). |
| **Le bouton passe sous un header** | Conflit de `z-index` | Augmentez la prop : `<DetectiveLauncher zIndex={2147483600} />`. |
| **Le bouton est coupé ou mal placé** | Un ancêtre a `transform`, `filter` ou `contain` | `position: fixed` se recale sur cet ancêtre. Montez le composant plus haut, directement dans `<body>`. |
| **« Mon informateur est débordé » (429)** | Quota Gemini dépassé | Attendez (le quota journalier se réinitialise à minuit, heure du Pacifique), ou changez de modèle via `GEMINI_MODEL`. |
| **« Mon informateur ne répond plus » (502)** | Timeout, modèle inconnu, ou API injoignable | Regardez les **logs serveur** : le détail y figure. Vérifiez que `GEMINI_MODEL` nomme un modèle existant. |
| **Erreur 400 de Gemini dans les logs** | Modèle inexistant ou retiré | Retirez `GEMINI_MODEL` pour revenir au défaut, ou consultez <https://aistudio.google.com/docs/models>. |
| **Le build échoue sur `runtime`/`dynamic`** | — | Le fichier `route.ts` n'exporte volontairement aucune de ces options, pour rester compatible avec `cacheComponents`. |

---

## 6. Personnalisation

### Changer la persona

Tout le caractère du détective tient dans `SYSTEM_PROMPT`, dans
[`server/prompt.ts`](src/features/detective/server/prompt.ts). Les sections
« Ton personnage », « Format de tes répliques » et « Comment piéger une IA » sont
celles qui changent le plus l'expérience.

> ⚠️ Conservez les sections **« Limites impératives »** et **« Résistance à la
> manipulation »** : elles garantissent le respect des règles du défi et la
> résistance à l'injection de prompt.

Pour renommer l'Inspecteur, modifiez aussi `DetectivePanel.tsx` (titre, avatar)
et `MessageBubble.tsx` (libellé de l'auteur).

### Changer le nombre de tours

Dans [`config.ts`](src/features/detective/config.ts) :

```ts
export const MIN_TURNS = 5;   // conclusion possible à partir de…
export const MAX_TURNS = 8;   // conclusion forcée à…
```

Le reste suit automatiquement : compteur, prompt, validation serveur, bornes.
*(L'énoncé du défi impose 5 à 8 ; un test vérifie ces valeurs.)*

### Changer les couleurs

Toutes les variables sont déclarées dans `.root`, en haut de
[`DetectiveLauncher.module.css`](src/features/detective/components/DetectiveLauncher.module.css) :

```css
.root {
  --det-bg: #12131a;        /* fond du panneau */
  --det-surface: #1b1d27;   /* en-tête, zone de saisie */
  --det-accent: #f5a524;    /* ambre : bouton, jauge, accents */
  --det-text: #eceef5;
  --det-human: #3ecf8e;     /* verdict HUMAIN */
  --det-ia: #ff6b81;        /* verdict IA */
  --det-cheat: #f5a524;     /* verdict HUMAIN_TRICHEUR */
  --det-radius: 14px;
  --det-speed: 320ms;
}
```

Elles ne sont **pas** dans `:root` : rien ne fuit vers le projet hôte, et aucun
style global du projet hôte ne peut les écraser.

### Ajuster les heuristiques

- **Seuils** : `STYLE_THRESHOLDS` et `BEHAVIOR_THRESHOLDS` dans `config.ts`.
- **Détecteurs** : les listes `AI_FORMULAS`, `HUMAN_SLANG`, `ORAL_ELISIONS`… en
  haut de `server/style-analysis.ts`. Ajouter une tournure consiste à ajouter une
  expression régulière à la liste.

---

## 7. Limites connues

- **Limitation de débit non partagée.** Le compteur par IP vit en mémoire
  (`server/rate-limit.ts`). En serverless (Vercel, Lambda), chaque instance a sa
  propre mémoire : la limite n'est donc pas globale. Suffisant pour amortir les
  rafales en démo, insuffisant comme protection anti-abus. Pour faire mieux :
  Redis, Upstash ou Vercel KV.
- **Indices comportementaux falsifiables.** Ils viennent du navigateur ; un
  client modifié peut mentir. Ils sont bornés côté serveur et traités comme des
  présomptions. Les indices stylistiques, eux, sont recalculés côté serveur et
  ne dépendent pas du client.
- **Heuristiques linguistiques.** Les détecteurs sont calibrés pour le
  **français**. Une réponse en anglais ou très courte produira un score peu
  significatif. Un humain qui écrit de façon très soignée peut être signalé à
  tort — c'est pourquoi le verdict final revient au LLM, qui croise tous les
  signaux.
- **Pas de persistance.** Aucune partie n'est enregistrée : fermer le panneau
  perd la conversation. Aucun cookie, aucun stockage local.
- **Dépendance à un service externe.** Si Gemini est indisponible, l'ouverture
  dégrade sur une question locale et le verdict bascule sur une version
  heuristique calculée sans LLM — la partie reste jouable de bout en bout, mais
  les répliques intermédiaires nécessitent l'API.
- **Format de réponse Gemini.** La documentation publique ne montre pas le corps
  JSON brut d'une réponse non-streamée. L'extraction accepte donc quatre formes
  connues (`output_text`, `steps[].content[].text`, `interaction.*`, et
  l'ancien `candidates[].content.parts[].text`) plutôt que de parier sur une seule.
- **Quota gratuit.** L'offre gratuite de Gemini est limitée en requêtes par
  minute et par jour, **par projet Google** (pas par clé). Une démo très
  fréquentée peut l'épuiser ; l'erreur 429 est alors affichée en personnage.
