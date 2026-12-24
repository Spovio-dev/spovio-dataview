# Spovio DataView — Analytics de matchs de padel

Application web qui transforme les CSV produits par le pipeline IA Spovio
(positions des joueurs, frappes, rebonds…) en statistiques de match :
position, intensité, frappes, contribution, service/retour, équipe et résumé.

- **Frontend** : React 18 + TypeScript (strict), Vite, Tailwind, React Query, Recharts, Framer Motion
- **Backend** : Flask + pandas/numpy (`backend/`, voir [backend/README.md](backend/README.md))
- **Fonction Vercel** : `api/interest.ts` (formulaire d'intérêt, Postgres)

## Démarrage en local

```bash
# 1. Backend (port 5000)
cd backend
pip install -r requirements.txt
python app.py

# 2. Frontend (port 8080), dans un autre terminal
npm install
npm run dev
```

Ouvrez `http://localhost:8080/upload`, importez les CSV d'un match puis
« Voir les Analytics ». En développement, Vite redirige `/api` vers le backend.

## Scripts

| Commande | Rôle |
|----------|------|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production (`dist/`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript (app + config Vite) |
| `cd backend && python -m pytest -q` | Tests backend |

## Configuration

Frontend (`.env`, voir `.env.example`) :

| Variable | Rôle |
|----------|------|
| `VITE_API_URL` | URL de l'API. Laisser vide pour utiliser `/api` (proxy Vite en dev, rewrite `vercel.json` en production). |
| `VITE_DEV_API_TARGET` | Cible du proxy Vite en dev (défaut `http://127.0.0.1:5000`). |

Fonction `api/interest.ts` (variables Vercel) :

| Variable | Rôle |
|----------|------|
| `POSTGRES_URL` | Base Postgres (`@vercel/postgres`) |
| `INTEREST_ADMIN_TOKEN` | Requis pour lire la liste (`GET`, `Authorization: Bearer …`). Sans lui, la lecture est refusée. |
| `INTEREST_ALLOWED_ORIGIN` | Origine CORS autorisée (défaut `*`) |

Backend : voir [backend/README.md](backend/README.md) (notamment
`SPOVIO_UPLOAD_TOKEN`, à définir en production ; la page d'upload propose un
champ « Clé d'upload » quand le serveur l'exige).

## Structure

```
src/
├── pages/              CsvUpload (import), MatchAnalytics (tableau de bord), NotFound
├── components/
│   ├── analytics/      en-tête, sélecteur de joueur, heatmap, jauges, onglets (tabs/)
│   └── ui/             toasts et tooltips (shadcn)
├── lib/api.ts          client HTTP typé
└── types/analytics.ts  forme exacte de la réponse du backend
backend/                API Flask + moteur de calcul (spovio_metrics/)
api/interest.ts         fonction serverless Vercel
```

## Déploiement

- **Vercel** (CI `.github/workflows/deploy-frontend.yml`) : lint, typecheck,
  build et tests backend, puis déploiement sur `main`. `vercel.json` redirige
  `/api/*` vers le backend (`https://api.spovio.net`).
- **Docker** (`Dockerfile` + `nginx.conf`) : nginx sert le build et redirige
  `/api` vers le service `demo-backend:5000` ; `--build-arg VITE_API_URL=…`
  seulement si l'API est ailleurs.
