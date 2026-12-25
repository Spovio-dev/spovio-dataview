> **Document historique.** Les formules et conventions à jour sont dans `backend/README.md` (section *Metric conventions*) et dans le code (`spovio_metrics/`). Ce document décrit le projet initial et certaines formules ont changé depuis.

# SPOVIO — Prompt de développement Backend (Analytics Padel)

## Contexte

Tu développes le backend d'analyse de matchs de padel pour SPOVIO. Le pipeline IA (Python, 2 caméras, RF-DETR, triangulation 3D) produit **6 fichiers CSV** après chaque match. Ton backend Flask doit :

1. **Ingérer** les 6 CSV
2. **Calculer** toutes les métriques d'analyse (5 onglets : Position, Intensité, Frappes, Équipe, Résumé)
3. **Servir** un JSON structuré consommé par le frontend React (port 8080)

Le backend tourne sur `http://127.0.0.1:5000`. Le frontend proxy `/api` vers ce port.

---

## 1. Schémas CSV (sorties du pipeline IA)

### 1.1 `players_frames.csv` (~95 000 lignes)
```
frame,t,rally,player,x_m,y_m,speed_ms,in_play
0,0.0,0,J1,8.424,17.723,,True
```
- **frame** : numéro d'image (0 à ~24 695 pour 16 min à 25 fps)
- **t** : temps en secondes
- **rally** : numéro du rally en cours (0 = hors jeu)
- **player** : J1, J2, J3, J4
- **x_m** : position X sur le terrain (0–10 m, largeur)
- **y_m** : position Y sur le terrain (0–20 m, longueur). **Le filet est à Y = 10 m.**
- **speed_ms** : vitesse instantanée en m/s (peut être vide). Max observé : ~7.4 m/s = 26.7 km/h
- **in_play** : True/False — le joueur est sur le terrain et en phase de jeu

**Équipes :** J1 + J2 = équipe A (commence côté Y < 10), J3 + J4 = équipe B (commence côté Y > 10) ; les équipes changent de côté pendant le match

### 1.2 `hits_events.csv` (~1 073 lignes)
```
frame,t_s,time,event,player,stroke,stroke_side,stroke_cam,stroke_m,stroke_conf,stroke_check,mp_stroke,mp_m,mp_vs_rf,team,X,Y,Z,speed_in_ms,speed_out_ms,confidence,source,camera,clearance_over_net_m,method,check
```
- **event** : `player_hit` (334), `floor_bounce` (375), `net_crossing` (270), `wall_Y0`/`wall_Y20` (53), `net_hit` (15), `wall_X0`/`wall_X10` (25)
- **player** : J1–J4 pour les `player_hit`, vide sinon
- **stroke** : ⚠️ **TOUJOURS VIDE** — la classification des coups (CD, revers, volée, smash, bandeja) n'est pas encore faite
- **speed_in_ms / speed_out_ms** : vitesse balle entrante/sortante en m/s
- **X, Y, Z** : coordonnées 3D de l'événement
- **team** : A ou B
- **confidence** : `high` ou `medium`

### 1.3 `ball3d_xyz.csv` (~14 773 lignes)
```
frame,t_s,time,X_m,Y_m,Z_m,source,arc_fit_err_m,plausible,in_court,jump_before
```
Position 3D de la balle image par image. 60% de couverture. Source = `both cameras` ou `arc model`.

### 1.4 `all_events.csv` (~772 lignes)
```
frame,t_sub,time,event,X,Y,Z,clearance_over_net_m,speed_in_ms,speed_out_ms,frames_in_arc,method
```
Tous les événements sans joueur (rebonds, passages filet, murs).

### 1.5 `rallies_selected.csv` (~46 lignes)
```
rally,serve_num,server,start_frame,end_frame,start_s,end_s,duration_s,end_reason,last_ball_s,team,side
1,1,J3,71,1122,2.84,44.89,42.05,ball lost,44.89,far,right
```

### 1.6 `players_heatmap_cells.csv` (~6 509 lignes)
```
player,view,x_from_m,x_to_m,y_from_m,y_to_m,seconds,share_pct
```
Heatmap pré-calculée par le pipeline. Cellules de 0.25 m.

---

## 2. Architecture Backend

```
backend/
├── app.py                 # Flask app, routes, CORS, cache
├── compute.py             # Moteur de calcul (toutes les métriques)
├── requirements.txt       # flask, flask-cors, pandas, numpy, scipy
├── data/
│   └── demo-match/        # 6 CSV pour le match de test
│       ├── players_frames.csv
│       ├── hits_events.csv
│       ├── ball3d_xyz.csv
│       ├── all_events.csv
│       ├── rallies_selected.csv
│       └── players_heatmap_cells.csv
└── PROMPT_BACKEND_DEV.md  # Ce fichier
```

### Endpoints

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/analytics/match/<match_id>` | Retourne TOUTES les métriques (5 onglets) |
| GET | `/api/videos/<match_id>` | Métadonnées du match (titre, court, date) |
| POST | `/api/match/upload` | Upload des 6 CSV (multipart) |
| GET | `/api/matches` | Liste des matchs disponibles |
| GET | `/api/health` | Health check |

### Réponse principale : `GET /api/analytics/match/<id>`

Le frontend attend `res.data.analytics` et `res.data.players`. Voici le contrat d'interface complet :

```jsonc
{
  "data": {
    "analytics": {
      "match_id": "demo-match",
      "date": "2026-12-12",
      "venue": "Yalla Padel Sousse",
      "court": "Court 1",
      "duration_s": 987.8,
      "fps": 25,
      "ball_coverage_pct": 59.8,
      "rallies_count": 46,
      "effective_time_s": 826,

      // === POSITION (par joueur) ===
      "position": {
        "J1": {
          "timeline": [{"time": "0'", "zone": 0.8}, {"time": "0'30", "zone": 0.9}, ...],
          // zone : 0 = fond, 1.5 = mi-court, 3 = filet
          "surface_pct": 45.7,       // % de cellules du demi-terrain visitées
          "dist_to_net_m": 6.5,      // distance moyenne au filet
          "shot_status": {
            "rebond_sol": 65,        // % des frappes dont le résultat est un rebond
            "retour_direct": 25,     // % — l'adversaire a renvoyé directement (volée)
            "balle_au_filet": 0,     // % — frappe dans le filet
            "directe_vitre": 10      // % — la balle a touché une vitre
          },
          "valid_pct": 100,          // % de frappes valides (pas de faute)
          "highlight": "Position de fond de court solide..."
        },
        "J2": { ... }, "J3": { ... }, "J4": { ... }
      },

      // === INTENSITÉ (par joueur) ===
      "intensity": {
        "J1": {
          "score": 79,               // 0-100
          "distribution": {"faible": 48, "moyen": 33, "eleve": 19},  // % du temps
          "sprints": {
            "count": 16,
            "distance_m": 42,
            "max_speed_kmh": 26.8
          },
          "sprint_distribution": {"short_0_2s": 81, "long_2_4s": 19},
          "player_load": 249.5,      // charge physique normalisée
          "calories_kcal": 138,
          "effective_time_min": 14,   // temps en jeu
          "total_time_min": 16,       // durée totale
          "recovery_hours": "36-48",
          "acceleration_timeline": [
            {"time": "0'", "acc": 1.2, "dec": -0.8}, ...
          ],
          "peak_accel": {"value": 3.1, "time": "5:23"},
          "peak_decel": {"value": -2.8, "time": "12:44"}
        }
      },

      // === FRAPPES (par joueur) ===
      "shots": {
        "J1": {
          "total": 69,
          "by_type": null,           // ⚠️ NULL tant que la classification n'est pas faite
          "speed_avg_kmh": 54.6,
          "speed_max_kmh": 118.4,
          "reaction_avg_s": 0.59,
          "reaction_min_s": 0.13,
          "trajectories": [
            {"startX": 8.89, "startY": 17.39, "endX": 5.24, "endY": 10.0,
             "type": "net_crossing", "speed_kmh": 40.7}
          ],
          "target_map": [{"x": 3.2, "y": 5.1, "type": "floor_bounce"}],
          "best_shots": [
            {"rank": 1, "name": "Frappe puissante au sol", "speed_kmh": 68.4,
             "time": "12:34", "description": "Frappe puissante au sol à 68 km/h"}
          ]
        }
      },

      // === ÉQUIPE (par équipe A ou B) ===
      "team": {
        "A": {
          "sync_score": 47,          // 0-100, % en zone optimale
          "avg_distance_m": 4.9,
          "formation_def_pct": 39,   // % temps en formation défensive
          "formation_off_pct": 52,
          "distance_timeline": [{"time": "0'", "distance": 5.2}, ...],
          "zone_distribution": {
            "optimal_5_7m": 47,
            "too_far_7m": 23,
            "too_close_5m": 30
          },
          "effort_split": {"J1": 48, "J2": 52},
          "effort_details": {
            "frappes": {"J1": 41, "J2": 59},
            "distance": {"J1": 47, "J2": 53},
            "sprints": {"J1": 55, "J2": 45}
          },
          "advice": "Montez ensemble au filet après un bon lob..."
        },
        "B": { ... }
      },

      // === RÉSUMÉ (par joueur) ===
      "summary": {
        "J1": {
          "best_stats": [
            {"label": "Régularité au Service", "value": "100%", "qualifier": "Excellente"},
            {"label": "Vitesse Max", "value": "26.8 km/h", "qualifier": "Explosif"},
            {"label": "Volume de Jeu", "value": "0.73 km", "qualifier": "Modéré"}
          ],
          "progression": null,       // null = pas de données historiques
          "coach_advice": {
            "strengths": ["Bonne régularité en fond de court", "..."],
            "improvements": ["Oser monter au filet", "..."],
            "program_url": null
          },
          "trend_pct": null
        }
      }
    },

    // === CARTES JOUEURS (header) ===
    "players": [
      {
        "player_slot": 1,
        "player_name": "Player 1",
        "player_id": "J1",
        "team": "A",
        "movement_data": {
          "distance_km": 0.73,
          "max_speed_kmh": 26.8,
          "avg_speed_kmh": 3.3
        },
        "shots_data": {"total_shots": 69},
        "position_data": {"net_presence_pct": 35, "role": "FOND DE COURT"},
        "overall_score": 76
      }
    ]
  }
}
```

---

## 3. Formules de calcul

### 3.1 Position

| Métrique | Formule | Source |
|----------|---------|--------|
| Distance (km) | `SUM(speed_ms × 0.04) / 1000` par joueur | players_frames |
| Vitesse max (km/h) | `MAX(speed_ms) × 3.6` | players_frames |
| Vitesse moy (km/h) | `MEAN(speed_ms WHERE in_play AND speed_ms > 0) × 3.6` | players_frames |
| Surface couverte (%) | Cellules heatmap avec `seconds > 0.5` / total cellules | players_heatmap_cells |
| Distance au filet (m) | `MEAN(ABS(y_m - 10)) WHERE in_play` | players_frames |
| Timeline position | Resample y_m toutes les 30s, convertir en zone 0-3 | players_frames |
| Shot status | Pour chaque player_hit, trouver l'événement d'atterrissage (skip net_crossing) | hits_events |
| Fautes | net_hit ou rebond hors terrain après un player_hit | hits_events |
| Performance score | `0.3×shots_norm + 0.25×coverage_norm + 0.25×speed_norm + 0.2×valid_norm` | composite |

**Conversion Y → Zone :**
- Équipe A (fond = Y élevé) : `zone = (20 - y) / 20 × 3`
- Équipe B (fond = Y bas) : `zone = y / 20 × 3`
- 0 = fond de court, 1.5 = mi-court, 3 = filet

### 3.2 Intensité

| Métrique | Formule |
|----------|---------|
| Distribution | `speed < 1.5 m/s → faible`, `1.5-3.5 → moyen`, `> 3.5 → élevé` |
| Sprints | Séquences où `speed_ms > 2.5 m/s` pendant `>= 8 frames` (0.32s) |
| Player Load | `SUM(ABS(diff(speed_ms))) / play_minutes × 0.8` — normalisé ~200-350 |
| Calories | `MET(8) × poids(75kg) × heures_effectives` |
| Temps effectif | `SUM(rallies.duration_s)` |
| Récupération | Load < 200 → "24-36h", < 300 → "36-48h", else "48-72h" |
| Accélération | `diff(speed_ms) / dt`, lissé moyenne mobile 25 frames, resample 5s |
| Score intensité | `0.3×sprint_ratio + 0.3×accel_intensity + 0.4×active_ratio` |

### 3.3 Frappes

| Métrique | Formule |
|----------|---------|
| Total | `COUNT(event = player_hit AND player = Jx)` |
| Par type | ⚠️ `stroke` vide → retourner `null` |
| Vitesse moy/max | `AVG/MAX(speed_out_ms) × 3.6` pour les player_hit du joueur |
| Temps de réaction | Pour chaque hit, remonter dans hits_events jusqu'au dernier floor_bounce ou net_crossing. `dt = t_hit - t_event_précédent` |
| Trajectoires | Segment (X,Y) du hit → (X,Y) de l'événement suivant |
| Carte de cibles | Coordonnées (X,Y) du premier floor_bounce/wall après chaque hit |
| Meilleurs coups | Top 5 par speed_out_ms |

### 3.4 Équipe

| Métrique | Formule |
|----------|---------|
| Distance partenaire | `SQRT((x1-x2)² + (y1-y2)²)` frame par frame |
| Score sync | `% du temps où distance ∈ [5, 7] m` |
| Formation défensive | Équipe A : les 2 joueurs `y > 13`. Équipe B : les 2 `y < 7` |
| Formation offensive | Au moins 1 joueur au filet (A : `y < 7`, B : `y > 13`) |
| Effort split | Ratio `(shots + distance + sprints) / total` entre partenaires |

### 3.5 Résumé

| Métrique | Source |
|----------|--------|
| Meilleures stats | Top 3 métriques avec qualificatif (seuils configurables) |
| Conseil coach | Règles if/then sur les métriques → liste de forces et axes |
| Progression | `null` (pas d'historique — Phase 4) |

---

## 4. Lancement de la plateforme de test

### Backend
```bash
cd backend
pip install -r requirements.txt
python app.py
# → http://127.0.0.1:5000
```

### Frontend
```bash
npm install
npm run dev
# → http://localhost:8080
# Naviguer vers /analytics/demo-match
```

Le Vite dev server proxy `/api` vers `http://127.0.0.1:5000`.

### Tester avec de nouveaux CSV
```bash
curl -X POST http://localhost:5000/api/match/upload \
  -F "match_id=new-match" \
  -F "file1=@players_frames.csv" \
  -F "file2=@hits_events.csv" \
  -F "file3=@ball3d_xyz.csv" \
  -F "file4=@all_events.csv" \
  -F "file5=@rallies_selected.csv" \
  -F "file6=@players_heatmap_cells.csv"
```
Puis naviguer vers `/analytics/new-match`.

---

## 5. Points d'attention

1. **stroke est toujours vide** — retourner `by_type: null`. Le frontend affiche un mock proportionnel en attendant.
2. **Conversion m/s → km/h** : multiplier par 3.6
3. **dt entre frames** = 1/25 = 0.04 s
4. **Le filet est à Y = 10 m**. Équipe A commence côté Y < 10, équipe B côté Y > 10 (voir `constants.py`) ; les équipes changent de côté.
5. **Les noms de fichiers CSV** peuvent avoir des suffixes numériques (ex: `hits_events (8).csv`). Le loader doit être tolérant.
6. **Pas de Flask en prod** — c'est un backend de test/démo. En production, remplacer par FastAPI ou intégrer dans le backend existant.
7. **Les valeurs numpy** doivent être converties en types Python natifs avant la sérialisation JSON.
8. **Cache** : les résultats sont mis en cache en mémoire. Invalider avec `POST /api/match/<id>/invalidate`.

---

## 6. Évolutions futures (hors scope immédiat)

- **Classification des coups** : quand le classifieur sera prêt, remplir la colonne `stroke` dans hits_events. Le backend calculera automatiquement `by_type`.
- **BDD historique** : remplacer le stockage fichier par PostgreSQL pour permettre la progression multi-matchs.
- **Profil joueur** : ajouter poids, taille, main dominante pour affiner calories et coach IA.
- **Coach IA** : remplacer les règles if/then par un prompt LLM avec les métriques du match.
- **Highlights vidéo** : extraction ffmpeg aux timestamps des meilleurs coups + upload Bunny CDN.
