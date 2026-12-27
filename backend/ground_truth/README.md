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

# Justesse de l'IA, événement par événement

La fiche `<match>_evenements.csv` liste **chaque événement que l'IA a vu**
pendant les échanges du match, sans l'échauffement : services, frappes,
rebonds, passages du filet, filet touché, murs du fond et de côté. Vous la
vérifiez sur la vidéo, ligne par ligne. Elle mesure l'hypothèse « l'IA est
juste à 99 % » avant qu'un moteur de règles s'appuie dessus.

Créer la fiche (elle n'écrase jamais une fiche déjà commencée) :

```
python ground_truth/events.py prepare match24-12-4min
```

## Remplir la fiche

Les colonnes `n`, `echange`, `moment`, `evenement` et `ia_detail` viennent de
l'IA : ne les modifiez pas. Pour chaque ligne, écrivez dans `verdict` :

| `verdict` | Quand | `correction` |
|---|---|---|
| `ok` | L'événement a eu lieu, et le détail est juste | vide |
| `autre` | L'événement a eu lieu, mais un détail est faux | **la bonne valeur**, ex. `J2`, `grillage`, `chez A`, `carré gauche`, `hors du terrain` |
| `faux` | L'événement n'a pas eu lieu | vide |
| `manquant` | **Ligne ajoutée** : un événement de la vidéo absent de la fiche | ce qu'il faut savoir, ex. `J3`, `de B vers A` |

- **Une ligne `manquant`** se met en bas de la fiche, sans `n`, avec `moment`
  (m:ss.s) et `evenement` : `Service`, `Frappe`, `Rebond`, `Passage du
  filet`, `Filet touché`, `Mur du fond` ou `Mur de côté`. Le numéro
  d'`echange` est facultatif, le moment suffit.
- **Regardez toute la vidéo, du début à la fin, même entre les échanges.**
  La fiche ne liste que ce que l'IA a vu pendant ses échanges : un service
  que l'IA n'a pas vu n'y figure pas du tout, avec tout son échange. Pour
  chaque service manqué, ajoutez une ligne `Service` `manquant` et une
  ligne `Fin de l'échange` (voir plus bas). L'échauffement n'est pas à noter.
- **Vérifiez un échange en entier avant de passer au suivant**, manquants
  compris. Le rappel (événements réels vus par l'IA) ne compte que les
  échanges entièrement vérifiés : un échange à moitié fait ne fausse rien.
- **Pour ne pas être influencé par la liste**, regardez d'abord l'échange
  au ralenti et comptez ses frappes et ses rebonds, puis comparez avec la
  fiche.
- **Les détails à regarder** :
  - `sert à droite` est la droite **du serveur** (face au filet) ;
  - `chez A (J1/J2)` est la moitié où se trouve l'équipe A à ce moment-là ;
  - `mur droit de cette équipe` est la droite des joueurs de cette équipe ;
  - le 1er rebond du service dit dans quel carré il tombe, et s'il est près
    d'une ligne (à moins de 30 cm) : regardez bien ceux-là ;
  - vitre ou grillage est déduit de la hauteur et de la distance au fond
    (terrain FIP, variante 1).
- Un événement à quelques images près est `ok`.

## Vainqueur et score de chaque échange

Chaque échange se termine par une ligne `Fin de l'échange` (`n` = `F01`,
`F02`...). Son `moment` est celui du service qui ouvre l'échange. Remplissez :

| Colonne | Contenu | Exemple |
|---|---|---|
| `vainqueur` | Équipe qui gagne le point : `A` (J1/J2), `B` (J3/J4), `?` si la vidéo ne permet pas de trancher, `aucun` si ce service n'a pas donné de point (1er service raté, let) | `B` |
| `score` | Score **du jeu après ce point**, équipe A d'abord : `15-0`, `30-40`, `40-40`, `AV A`, ou `jeu A` / `jeu B` quand le point termine le jeu. En tie-break : `3-2` | `15-30` |
| `remarque` | Comment le point finit, ce qui est douteux | `J3 filet`, `double faute J1` |

- Une ligne `verdict` ne se met pas sur une fin d'échange : laissez-le vide.
- Pour un **échange que l'IA n'a pas vu**, ajoutez en bas une ligne sans
  `n`, avec `evenement` = `Fin de l'échange`, le `moment` de son service,
  le `vainqueur` et le `score`.
- **Ne devinez jamais un vainqueur** : écrivez `?` et expliquez dans
  `remarque`, comme pour la fiche des points.

Le script compare ces points à ceux du moteur de l'app (et plus tard du
moteur de règles) : points retrouvés, bon vainqueur, points absents ou en
trop. Un point du moteur au service d'une fin d'échange encore vide n'est
pas compté « en trop » : il n'est simplement pas encore vérifié. Cette fiche
remplace donc la fiche des points (`match24-12-4min.csv`) pour ce match.
- Les règles d'Excel et des `;` sont les mêmes que pour la fiche des points.

## Mesurer

```
python ground_truth/events.py compare match24-12-4min
```

Le script affiche, pour chaque type d'événement :

- **précision** : la part des événements de l'IA qui ont eu lieu ;
- **rappel** : la part des événements réels que l'IA a vus (échanges
  vérifiés en entier) ;
- **détail juste** : la part des événements trouvés sans correction.

Puis la liste des événements faux, corrigés et manquants, la comparaison
des vainqueurs, et des **indices
d'erreur 3D** qui ne demandent aucune saisie : un filet touché au-dessus de la
bande ou un passage du filet sous la bande sont impossibles, leur écart est
donc une erreur de hauteur. Avec les rebonds de service dont vous corrigez le
carré (leur distance à la ligne est dans `ia_detail`), ces écarts servent à
fixer les tolérances du moteur de règles.

Sur ce match court (15 services, 2 filets touchés, 7 murs de côté), un seul
événement faux pèse lourd : le script donne les nombres, pas seulement les
pourcentages.
