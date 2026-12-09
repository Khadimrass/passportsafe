# PassportSafe

**Le vol le moins cher n'est pas toujours le bon pour ton passeport.**

🔗 **Démo en ligne : [passportsafe.onrender.com](https://passportsafe.onrender.com/)**
*(hébergement gratuit : la première ouverture peut prendre 30 à 50 secondes si le site était en veille)*

PassportSafe analyse un itinéraire aérien selon la nationalité du voyageur : visa de transit aéroportuaire à chaque escale,
passage obligatoire par l'immigration, changement d'aéroport, escale trop longue, entrée à destination. Il calcule aussi le
budget total du voyage et l'épargne mensuelle nécessaire.

> *English summary — PassportSafe is a full-stack web app (FastAPI + React/TypeScript) that checks flight itineraries
> against the traveller's passport: Schengen/UK airport-transit-visa rules, landside transits, risky layovers and
> destination entry requirements. It decodes Google Flights links (protobuf), plugs into the Duffel flight API, and
> computes a trip budget with live ECB exchange rates. Rules are versioned JSON with official sources; 34 automated tests.
> Live demo: https://passportsafe.onrender.com/*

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
| **Chercher des vols** | Recherche via l'API Duffel (ou données de démo réelles), tri par prix, tampon de verdict sur chaque offre, filtre « masquer les vols qui exigent un visa de transit ». |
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
| Noms des pays en français | [stefangabos/world_countries](https://github.com/stefangabos/world_countries) | MIT |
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
│   │   ├── providers/       Duffel (réel) + démo (offres relevées)
│   │   ├── budget.py        budget + plan d'épargne
│   │   ├── rates.py         taux de change avec cache et repli hors ligne
│   │   ├── rules/           règles versionnées (JSON sourcé)
│   │   └── data/            jeux de données compactés
│   ├── scripts/build_data.py
│   └── tests/               34 tests (moteur, décodeur, API)
├── frontend/                React 18 + TypeScript + Vite, interface en français
├── Dockerfile               image unique : build du frontend puis API qui le sert
└── .github/workflows/ci.yml lint + tests + build front + build Docker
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

### Recherche de vols réelle

Sans clé, la recherche fonctionne en mode démo (offres Istanbul → Antananarivo relevées sur Google Flights).
Pour chercher n'importe quel trajet, crée un compte [Duffel](https://duffel.com), copie le jeton du **mode test** (gratuit)
et ajoute-le dans `.env` :

```bash
DUFFEL_ACCESS_TOKEN=duffel_test_...
```

## Tests

```bash
cd backend && pytest -q && ruff check .
```

Les tests reprennent des cas réels : vol Ethiopian via Addis-Abeba (OK), Aegean + Ethiopian via Athènes (à vérifier),
transit à Paris et Amsterdam avec un passeport sénégalais (VTA requis), aéroport allemand sans zone de transit,
billets séparés à Dubaï, escale de 19 h 40, dispense grâce à un visa américain, décodage d'un vrai lien Google Flights…

## Déploiement

L'image Docker écoute sur `$PORT` : elle se déploie telle quelle sur Render, Railway, Fly.io ou Google Cloud Run.
Variables : `DUFFEL_ACCESS_TOKEN` (optionnelle), `CORS_ORIGINS` (si le frontend est servi ailleurs).

## Limites connues

- Les règles de visa changent : la base indique sa date (`as_of`) et chaque vérification cite sa source.
  Avant d'acheter, confirmer avec la compagnie (Timatic) ou l'ambassade.
- Listes nationales de VTA couvertes : France, Allemagne, Pays-Bas, Espagne (officielles) ; Belgique, Luxembourg (partielles) ;
  Grèce (source secondaire). Les autres pays Schengen tombent en « À vérifier » pour les nationalités soumises à visa.
- Les liens Google Flights ne contiennent pas les horaires : la durée des escales n'est vérifiée qu'avec Duffel ou en saisie manuelle.

## Pistes d'évolution

- Prédiction « acheter maintenant ou attendre » à partir de l'historique des prix (modèle ML entraîné sur des relevés quotidiens).
- Alertes de prix sur Telegram pour un trajet et un passeport donnés.
- Compléter les listes nationales de VTA (Italie, Portugal, Suisse…) et ajouter un test par source.
- Préréglages de budget pour plus de destinations.
