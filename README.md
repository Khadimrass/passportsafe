# PassportSafe

**Français** | [English](README.en.md)

**Le vol le moins cher n'est pas toujours le bon pour ton passeport.**

**En ligne, en français et en anglais : [passportsafe.onrender.com](https://passportsafe.onrender.com/)**
*(hébergement gratuit : la première ouverture peut prendre 30 à 50 secondes si le site était en veille)*

PassportSafe analyse un itinéraire aérien selon la nationalité du voyageur : visa de transit aéroportuaire à chaque escale,
passage obligatoire par l'immigration, changement d'aéroport, escale trop longue, entrée à destination. Il suit ensuite le
prix chaque jour en ne gardant que les vols possibles avec ce passeport, prédit s'il vaut mieux **acheter maintenant ou
attendre**, envoie des **alertes Telegram** et calcule le budget total du voyage.

![Analyse d'un lien Google Flights](docs/analyse-lien.png)

## Le problème

Les comparateurs (Google Flights, Skyscanner…) classent les vols par prix et durée, sans tenir compte du passeport.
Pour un voyageur africain, un vol Istanbul → Antananarivo via Athènes à 39 000 TRY peut sembler le meilleur choix… alors
qu'une escale dans l'espace Schengen peut exiger un **visa de transit aéroportuaire (VTA)**, même sans sortir de l'aéroport.
La France ou les Pays-Bas, par exemple, l'exigent pour les passeports sénégalais.

## Fonctionnalités

| Outil | Ce qu'il fait |
|---|---|
| **Vérifier un lien** | Colle un lien Google Flights : le paramètre `tfs` (Protocol Buffers en base64) est décodé pour retrouver vols, escales et compagnies, puis chaque escale est analysée. |
| **Chercher des vols** | Vrais résultats Google Flights (via SerpApi), tri par prix, tampon de verdict sur chaque offre, filtre « masquer les vols qui exigent un visa de transit », indicateur Google « prix bas / habituel / élevé ». |
| **Suivre un prix** | Relevé quotidien d'un trajet, prix le plus bas **parmi les vols possibles avec ton passeport**, courbe d'historique, conseil « acheter / attendre / surveiller », prix cible, alertes Telegram. |
| **Saisir un itinéraire** | Saisie manuelle avec heures locales : durée réelle des escales calculée avec les fuseaux horaires, billets séparés, retour. |
| **Budget** | Vol + visa + coût sur place + marge, converti dans la devise de son choix (taux BCE, franc CFA à parité fixe), avec le montant à épargner par mois. |

Le profil (passeport, pays de résidence, visas et titres de séjour détenus) est pris en compte partout :
un visa américain ou un titre de séjour UE dispense par exemple du VTA Schengen.

## Comment le moteur décide

Chaque escale produit des vérifications avec un statut gradué ; le plus grave devient le verdict (le « tampon ») :

`ok` < `info` < `action` (e-Visa, ETA à demander) < `check` (à vérifier) < `likely` (probablement requis) < `required` (visa requis) < `blocked`

```mermaid
flowchart TD
    A[Escale] --> B{Changement d'aéroport,<br/>billets séparés ou > 24 h ?}
    B -- oui --> E[Entrée dans le pays<br/>exigences du passeport]
    B -- non --> C{Pays de l'escale}
    C -- Schengen, vol suivant hors Schengen --> S{Nationalité dispensée de visa ?<br/>Document qui dispense ?}
    S -- non --> L{Liste commune UE ?}
    L -- oui --> R[VTA requis]
    L -- non --> N{Liste nationale du pays}
    N -- nationalité listée --> R
    N -- liste complète, non listée --> OK[OK côté piste]
    N -- liste incomplète --> V[À vérifier]
    C -- Schengen, vol suivant dans Schengen --> E
    C -- États-Unis / Canada --> E
    C -- Royaume-Uni --> UK[DATV probable pour les visa nationals]
    C -- autre pays --> OK
```

Les règles vivent dans [`backend/app/rules/transit_rules.json`](backend/app/rules/transit_rules.json), avec pour chaque
liste : la source, la date et un niveau de confiance (`official` / `secondary`) et un indicateur `complete`.
Quand une liste nationale n'est pas complète dans la base, l'appli **n'affirme pas** que le transit est sûr :
elle affiche « À vérifier ».

## Données

| Donnée | Source | Licence |
|---|---|---|
| Exigences d'entrée par passeport (199 × 199) | [Passport Index dataset](https://github.com/ilyankou/passport-index-dataset) | MIT |
| Aéroports (IATA, pays, fuseau, coordonnées) | [mwgg/Airports](https://github.com/mwgg/Airports) | MIT |
| Compagnies aériennes | [OpenFlights](https://github.com/jpatokal/openflights) | ODbL |
| Noms des pays | [stefangabos/world_countries](https://github.com/stefangabos/world_countries) (français), [mledoze/countries](https://github.com/mledoze/countries) (anglais) | MIT, ODbL |
| Listes de VTA | France-Visas, Auswärtiges Amt, NetherlandsWorldwide, gouvernement espagnol, Commission européenne, UK Home Office | Sources publiques |
| Taux de change | [Frankfurter](https://www.frankfurter.app) (Banque centrale européenne) | Libre |

`python backend/scripts/build_data.py` retélécharge et compacte les jeux de données.

## Architecture

```
passportsafe/
├── backend/                 FastAPI (Python 3.12)
│   ├── app/
│   │   ├── engine.py        moteur de règles (transit, entrée, escales)
│   │   ├── gflights.py      décodeur protobuf des liens Google Flights
│   │   ├── providers/       SerpApi (Google Flights), Duffel, démo (offres relevées)
│   │   ├── search_service.py cache des recherches + garde-fou sur le quota mensuel
│   │   ├── tracking.py      relevés quotidiens, historique, alertes
│   │   ├── predict.py       modèle « acheter ou attendre » + règles de repli
│   │   ├── telegram.py      bot : /start, /suivis, /stop, alertes
│   │   ├── db.py            SQLAlchemy (PostgreSQL en production, SQLite en local)
│   │   ├── langue.py        français ou anglais selon `?langue=`
│   │   ├── budget.py        budget + plan d'épargne
│   │   ├── rates.py         taux de change avec cache et repli hors ligne
│   │   ├── rules/           règles versionnées (JSON sourcé)
│   │   └── data/            jeux de données compactés
│   ├── scripts/build_data.py
│   └── tests/               85 tests (moteur, décodeur, API, suivi, ML, Telegram, langues)
├── frontend/                React 18 + TypeScript + Vite, interface en français et en anglais
├── Dockerfile               image unique : build du frontend puis API qui le sert
└── .github/workflows/
    ├── ci.yml               lint + tests + build front + build Docker
    └── collect.yml          relevé quotidien des prix (cron)
```

## Lancer en local

```bash
# API
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload            # http://localhost:8000/docs

# Interface (autre terminal)
cd frontend
npm install
npm run dev                              # http://localhost:5173
```

Avec Docker :

```bash
docker compose up --build                # http://localhost:8000
```

### Vrais prix, suivi, alertes : configuration

Sans clé, l'appli tourne en mode démo (offres Istanbul → Antananarivo relevées sur Google Flights). Pour tout activer,
ajoute ces variables d'environnement (sur Render : *Environment*). Voir aussi [`.env.example`](.env.example).

| Variable | Où l'obtenir | Rôle |
|---|---|---|
| `SERPAPI_API_KEY` | [serpapi.com](https://serpapi.com), offre gratuite : 250 recherches/mois | Vrais prix Google Flights + historique de prix |
| `DATABASE_URL` | [neon.tech](https://neon.tech), Postgres gratuit | Garde les suivis et l'historique (le disque de Render est effacé à chaque redéploiement) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | [@BotFather](https://t.me/BotFather) sur Telegram, commande `/newbot` | Bot d'alertes |
| `TELEGRAM_WEBHOOK_SECRET` | une chaîne aléatoire de ton choix | Vérifie que les messages viennent bien de Telegram |
| `JOB_SECRET`, `APP_URL` | une chaîne aléatoire, et l'adresse du site | Protège les tâches planifiées |

Puis, dans GitHub : *Settings → Secrets and variables → Actions*, ajoute `APP_URL` et `JOB_SECRET` (mêmes valeurs).
Le workflow [`collect.yml`](.github/workflows/collect.yml) appelle `/api/jobs/collect` chaque matin.

Une seule fois, pour brancher le bot :

```bash
curl -X POST -H "X-Job-Secret: $JOB_SECRET" "$APP_URL/api/jobs/telegram-setup"
```

> Duffel reste branché en option, mais son mode test (`duffel_test_…`) ne renvoie que des offres fictives :
> les vrais prix exigent un compte Duffel activé.

## Suivi des prix et prédiction « acheter ou attendre »

```mermaid
flowchart LR
    GH[GitHub Actions<br/>cron quotidien] -->|POST /api/jobs/collect| API
    API -->|recherche| SERP[SerpApi<br/>Google Flights]
    SERP -->|vols + historique de prix| API
    API -->|analyse visa de chaque vol| ENG[Moteur de règles]
    API -->|relevés, historique| DB[(PostgreSQL)]
    DB --> ML[Modèle scikit-learn]
    ML -->|acheter / attendre| API
    API -->|baisse, prix cible atteint| TG[Bot Telegram]
```

**Ce que le suivi mesure.** À chaque relevé, tous les vols trouvés passent dans le moteur de règles : le prix suivi est le
moins cher **parmi les vols sans visa de transit** pour le passeport du voyageur. Le vol le moins cher affiché par Google
peut donc être écarté (exemple réel : Istanbul → Antananarivo via Paris pour un passeport sénégalais).

**Le modèle.** Question posée : *le prix va-t-il baisser d'au moins 5 % dans les 7 prochains jours ?*

- Données : séries de prix réelles par route et date de départ (historique fourni par Google Flights + relevés quotidiens).
- Variables, calculées uniquement à partir du passé : jours avant le départ, prix rapporté au minimum et à la médiane observés,
  tendance sur 7 et 14 jours, volatilité, mois et jour de la semaine du départ.
- Modèle : `HistGradientBoostingClassifier`, évalué sur une **coupure temporelle** (entraînement sur le passé, test sur la
  période la plus récente) et comparé à une référence naïve (classe majoritaire). Les métriques sont exposées sur `/api/model`.
- Réentraînement automatique chaque semaine. Tant qu'il y a moins de 150 exemples, des **règles transparentes** prennent le
  relais (indicateur de Google, proximité du départ, tendance), et l'interface indique quelle méthode a été utilisée.

**Les alertes Telegram** partent quand le prix passe sous le prix cible, baisse d'au moins 5 % depuis la dernière alerte,
ou quand le conseil passe à « Acheter maintenant ». Commandes du bot : `/suivis`, `/stop <numéro>`, `/aide`.

**Le quota gratuit est protégé** : les recherches sont mises en cache 6 heures, un plafond mensuel (`SERPAPI_MONTHLY_LIMIT`)
bloque les appels au-delà, le nombre de suivis actifs est limité (`MAX_ACTIVE_WATCHES`) et un relevé manuel n'est possible
que toutes les 6 heures.

## Deux langues

- Chaque texte est écrit en français et en anglais côte à côte, là où il sert (`t("français", "English")`), sur le site comme sur le serveur. L'API répond en anglais avec `?langue=en`.
- Les règles ne sont écrites qu'une fois : en anglais, seuls leurs textes sont remplacés (`rules/en.json`). Les tests vérifient que les deux langues donnent les mêmes verdicts.
- Un suivi garde la langue dans laquelle il a été créé : ses alertes Telegram partent dans cette langue.

## Tests

```bash
cd backend && pytest -q && ruff check .
```

Les tests reprennent des cas réels : vol Ethiopian via Addis-Abeba (OK), Aegean + Ethiopian via Athènes (à vérifier),
transit à Paris et Amsterdam avec un passeport sénégalais (VTA requis), aéroport allemand sans zone de transit,
billets séparés à Dubaï, escale de 19 h 40, dispense grâce à un visa américain, décodage d'un vrai lien Google Flights…

## Déploiement

L'image Docker écoute sur `$PORT` : elle se déploie telle quelle sur Render, Railway, Fly.io ou Google Cloud Run.
Variables : voir le tableau de configuration plus haut ; `CORS_ORIGINS` seulement si le frontend est servi ailleurs.

## Limites connues

- Les règles de visa changent : la base indique sa date (`as_of`) et chaque vérification cite sa source.
  Avant d'acheter, confirmer avec la compagnie (Timatic) ou l'ambassade.
- Listes nationales de VTA couvertes : France, Allemagne, Pays-Bas, Espagne (officielles ; les consulats d'Espagne se contredisent sur certains pays, dont le Sénégal, affichés « probablement requis ») ; Belgique, Luxembourg (partielles) ;
  Grèce (source secondaire). Les autres pays Schengen tombent en « À vérifier » pour les nationalités soumises à visa.
- Les liens Google Flights ne contiennent pas les horaires : la durée des escales est vérifiée avec la recherche en direct ou en saisie manuelle.
- Le modèle de prédiction a besoin de données : il s'améliore à mesure que les suivis accumulent des relevés.
- Les résultats Google Flights détaillent l'aller ; le prix affiché est celui de l'aller-retour.

## Pistes d'évolution

- Migrations de base de données avec Alembic.
- Analyse visa des vols retour (requête SerpApi supplémentaire par offre).
- Compléter les listes nationales de VTA (Italie, Portugal, Suisse…) et ajouter un test par source.
- Préréglages de budget pour plus de destinations.
