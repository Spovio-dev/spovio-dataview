# Vérité terrain : score annoté d'après la vidéo

Chaque fichier `<match>.csv` décrit les points d'un match, notés en regardant la
vidéo, **sans partir de la liste de l'app**. Il sert à vérifier chaque règle de
score : une règle n'est gardée que si le résultat se rapproche de la vidéo sans
créer de nouvelle erreur.

## Colonnes

| Colonne | Contenu | Exemple |
|---|---|---|
| `point` | Numéro du point | `1` |
| `debut` | Moment du service qui ouvre le point (m:ss ou m:ss.s) | `0:06.6` |
| `serveur` | Joueur qui sert : `J1` à `J4` | `J1` |
| `vainqueur` | Équipe qui gagne le point : `A` (J1/J2), `B` (J3/J4), ou `?` si la vidéo ne permet pas de trancher | `B` |
| `fin` | Comment le point finit, et par qui | `J2 filet`, `J3 dehors`, `J1 vitre directe`, `J4 double rebond`, `J1 winner`, `J2 double faute` |
| `remarque` | 1ers services ratés, lets, ce qui est douteux | `1er service J1 dans le filet à 0:45.2`, `let à 1:02`, `smash revenu, J3 touche ?` |

- **Remplissez `fin` pour chaque point**, même si la colonne est facultative :
  c'est elle qui dira quelle règle de l'app se trompe (filet, service, vitre,
  double rebond...).
- Un 1er service raté et un let ne sont **pas des points** : n'en faites pas
  une ligne, sinon la comparaison les compte comme des points manqués par
  l'app. Notez-les dans `remarque` du point qui suit, avec leur moment.
- **Ne devinez jamais un vainqueur.** Si la vidéo ne permet pas de trancher,
  écrivez `?` et expliquez le doute dans `remarque`. Le point compte comme un
  point (il n'apparaît pas comme manqué) mais il n'est pas jugé : la
  comparaison le liste à part, à revoir. Un vainqueur deviné pourrait faire
  valider une mauvaise règle.
- `debut` est le moment du service qui ouvre le point (le 2e service quand le
  1er est raté).
- Laissez les lignes en trop vides : elles sont ignorées.

## Remplir la fiche

**De préférence dans VS Code** (ou un éditeur de texte) : le fichier reste tel
que vous l'écrivez.

Excel réglé en français est accepté : `compare.py` lit les `;`, les accents
Windows et la virgule décimale (`2:10,9`). Mais Excel peut transformer un
moment tapé `2:10` en `02:10:00` (2 h 10 min) : `compare.py` refuse ces
moments à trois parties et indique les lignes à corriger, plutôt que de les
lire de travers. Une ligne illisible arrête la comparaison avec son numéro.

## Comparer avec l'app

Depuis le dossier `backend/` :

```
python ground_truth/compare.py match24-12-4min
```

Le script associe chaque point annoté au point de l'app le plus proche dans le
temps (au plus 4 s d'écart), puis affiche les points manqués, les points en
trop, les serveurs et les vainqueurs différents.
