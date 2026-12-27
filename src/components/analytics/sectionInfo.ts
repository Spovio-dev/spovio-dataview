import { SHOW_STROKE_SIDE, SHOW_UNCERTAIN } from '@/lib/displayMode';

/** A paragraph about doubtful detections: not in production. */
const aboutUncertain = (text: string): string[] => (SHOW_UNCERTAIN ? [text] : []);

/** Help texts shown by <InfoPopup />, one entry per analytics section.
 *  In production mode, texts never mention the "Non déterminé" shots and points. */
export const SECTION_INFO: Record<string, { title: string; paragraphs: string[] }> = {
  heatmap: {
    title: 'Heatmap Terrain',
    paragraphs: [
      'Visualisation de votre position sur le terrain pendant le match, ramenée dans votre moitié (les changements de côté sont repliés). Les zones chaudes (rouge/jaune) montrent où vous avez passé le plus de temps.',
      'À l\'ouverture, le match est rejoué du début à la fin : la chaleur se construit au fil du temps passé à chaque endroit et chaque impact apparaît au moment de sa frappe. « Rejouer » relance la lecture ; l\'horloge affiche un curseur pour choisir un moment du match.',
      `Les points colorés représentent vos impacts de balle classés par statut : retour direct, rebond au sol, balle au filet, directe vitre${SHOW_UNCERTAIN ? ', dehors ou non déterminé' : ' ou dehors'}. Ce sont les mêmes frappes, avec les mêmes couleurs, que dans les trajectoires de l'onglet Frappes.`,
    ],
  },
  statut_frappes: {
    title: 'Statut des Frappes',
    paragraphs: [
      'Répartition de vos frappes des points du match (tous les services détectés par l\'IA, dès le début de la vidéo) selon leur résultat, décidé par la même règle que le score : retour direct (volée), rebond au sol, balle au filet ou dans votre camp (faute), directe vitre (faute), dehors (faute).',
      'Un 1er service raté compte comme une faute : l\'app le reconnaît quand le même joueur ressert du même côté moins de 15 s après un rallye où seul son service a été joué (après un point, le serveur change de côté). Il est classé selon ce que l\'IA a vu (balle au filet, directe vitre ou dehors) ; s\'il n\'a pas été vu, il n\'apparaît pas sur la heatmap. Ce n\'est pas un point : le 2e service suit.',
      ...aboutUncertain('« Non déterminé » : la dernière frappe d\'un point dont la détection de l\'IA est douteuse. Elle n\'est comptée ni valide ni faute, comme les points non déterminés de la contribution.'),
      'Cherchez à maximiser vos retours directs et rebonds, tout en minimisant les balles au filet.',
    ],
  },
  valides_fautes: {
    title: 'Balles Valides vs Fautes',
    paragraphs: [
      'Ratio entre vos balles en jeu (rebond au sol + retour direct) et vos fautes directes (balle au filet, directe vitre, dehors). Vos fautes directes sont exactement les points perdus sur vos fautes dans l\'onglet Contribution.',
      'Un ratio élevé de balles valides montre que vous êtes régulier avec une prise de risque contrôlée.',
    ],
  },
  score_performance: {
    title: 'Score de Performance',
    paragraphs: [
      'Votre score composite calculé à partir de plusieurs indicateurs : nombre de frappes, couverture du terrain, vitesse de déplacement et précision.',
      'Ce score vous permet de comparer votre performance globale avec les autres joueurs du match.',
    ],
  },
  distance: {
    title: 'Distance Parcourue',
    paragraphs: [
      'Distance totale que vous avez parcourue pendant le match, calculée à partir du tracking de vos positions frame par frame.',
      'Votre vitesse moyenne est la moyenne de votre vitesse sur toute la durée suivie (pauses entre les points comprises), soit environ cette distance divisée par la durée de la vidéo.',
    ],
  },
  vitesse: {
    title: 'Vitesse',
    paragraphs: [
      'Votre vitesse maximale atteinte pendant le match (lissée sur 5 images pour écarter les sauts du tracking, comme pour les sprints) et votre vitesse moyenne sur l\'ensemble du jeu.',
      'Vos pics de vitesse correspondent généralement à vos sprints pour rattraper des balles ou monter au filet.',
    ],
  },
  surface: {
    title: 'Surface Couverte',
    paragraphs: [
      'Part de votre demi-terrain (cases de 50 cm) où vous êtes resté au moins 0,5 s pendant le match. Les changements de côté ne comptent pas comme du terrain couvert.',
      'Une couverture élevée montre que vous êtes mobile et que vous contrôlez bien votre espace de jeu.',
    ],
  },
  distance_filet: {
    title: 'Distance au Filet',
    paragraphs: [
      'Votre distance moyenne par rapport au filet. Elle indique votre style de jeu dominant : filet (moins de 3 m), mi-court (3 à 6 m) ou fond de court (plus de 6 m).',
      'Si vous êtes souvent proche du filet, vous adoptez un jeu offensif. Si vous restez en fond, vous privilégiez la défense.',
    ],
  },
  couverture: {
    title: 'Couverture du Terrain',
    paragraphs: [
      'Couverture horizontale : l\'amplitude de vos déplacements latéraux (gauche-droite). Couverture verticale : l\'amplitude de vos déplacements avant-arrière.',
      'Une bonne couverture dans les deux axes vous permet de répondre à tous les types de jeu de vos adversaires.',
    ],
  },
  repartition_zone: {
    title: 'Répartition par Zone',
    paragraphs: [
      'Distribution de votre temps passé dans chaque zone selon votre distance au filet, quel que soit le côté du terrain : Attaque (moins de 3 m), Transition (3 à 6 m), Défense (plus de 6 m).',
      'Cette répartition reflète votre style de jeu et votre positionnement tactique.',
    ],
  },
  evolution_position: {
    title: 'Évolution Position',
    paragraphs: [
      'Graphique montrant comment votre position sur le terrain a évolué au fil du match.',
      'Vous pouvez identifier vos changements de stratégie ou les phases où la fatigue a impacté votre placement.',
      'Chaque point est votre distance moyenne au filet sur 30 secondes (Filet = 0 m, Mi-court = 5 m, Fond = 10 m), quel que soit le côté du terrain. Un trou dans la courbe signifie que vous n\'avez pas été suivi pendant ces 30 secondes.',
    ],
  },
  intensite: {
    title: 'Intensité de Jeu',
    paragraphs: [
      'Votre indice d\'intensité, de 0 à 100, calculé à partir de votre vitesse, vos accélérations, vos sprints et votre charge physique. C\'est un ordre de grandeur, utile pour comparer vos matchs, pas une mesure.',
      'La distribution Faible/Moyen/Élevé montre le pourcentage de temps que vous avez passé à chaque niveau d\'effort.',
    ],
  },
  sprints: {
    title: 'Sprints',
    paragraphs: [
      'Nombre de sprints que vous avez effectués (accélérations rapides au-dessus d\'un seuil de vitesse), votre distance totale de sprint et votre vitesse max.',
      'La distribution par durée (0-1s, 1-3s) indique si vos efforts sont courts et explosifs ou plus soutenus.',
    ],
  },
  charge_physique: {
    title: 'Charge Physique',
    paragraphs: [
      'La charge par minute additionne vos changements de vitesse au sol (accélérations et freinages), mesurés par le suivi des joueurs, rapportés à une minute de jeu. C\'est un rythme, pas un total du match : un match long et un match court au même rythme ont la même charge par minute.',
      'Les calories utilisent le MET du padel, un poids de 75 kg et la durée de la vidéo : c\'est un ordre de grandeur, le même pour les 4 joueurs.',
    ],
  },
  acceleration: {
    title: 'Accélération & Décélération',
    paragraphs: [
      'La courbe montre, pour chaque tranche de temps, votre plus forte accélération (au-dessus de 0) et votre plus fort freinage (en dessous de 0). Les deux pics du match sont marqués d\'un point sur la courbe.',
      'Les pics sont votre plus forte accélération et votre plus fort freinage, moyennés sur 1 s. Les sauts du tracking (position perdue quelques images, joueur « vu » derrière la vitre) sont écartés, d\'où des valeurs réalistes (en général 2 à 6 m/s²).',
      'Un nombre élevé de changements de rythme montre que vous avez un jeu dynamique avec beaucoup de transitions offensives/défensives.',
    ],
  },
  temps_reaction: {
    title: 'Temps de Réaction',
    paragraphs: [
      'Votre temps moyen entre la frappe adverse et la première hausse nette de votre vitesse (+0,5 m/s), cherchée dans les 0,6 s qui suivent. Indicatif : le suivi des joueurs n\'est pas assez fin pour mesurer un vrai temps de réaction.',
      'Un temps de réaction court est essentiel pour la volée et le jeu au filet. Le minimum indique votre meilleure réactivité du match.',
    ],
  },
  fatigue: {
    title: 'Fatigue',
    paragraphs: [
      'Votre vitesse moyenne pendant les échanges dans la 1re moitié des échanges du match, puis dans la 2e moitié, et la variation entre les deux.',
      'Une baisse de vitesse en 2e moitié peut signaler de la fatigue ; une hausse veut dire que vous avez accéléré. Le résultat dépend aussi du jeu (échanges plus ou moins longs).',
    ],
  },
  trajectoires: {
    title: 'Trajectoires & Cibles Adverses',
    paragraphs: [
      'Chaque flèche va de votre frappe au premier impact de la balle (sol, vitre ou joueur). Les couleurs indiquent le résultat de la frappe.',
      'Identifiez vos schémas de jeu, les zones que vous ciblez le plus et vos tendances tactiques.',
    ],
  },
  repartition_frappes: {
    title: 'Répartition des Frappes',
    paragraphs: [
      'Distribution de vos frappes selon votre distance au filet au moment de la frappe : au filet (moins de 3 m), mi-court (3 à 6 m), fond de court (plus de 6 m).',
      'Montre votre positionnement offensif/défensif au moment où vous frappez la balle.',
    ],
  },
  vitesse_frappe: {
    title: 'Vitesse de Frappe',
    paragraphs: [
      'Votre vitesse moyenne et maximale de sortie de balle après la frappe. Le max représente votre frappe la plus rapide.',
      'D\'après le suivi de balle de l\'IA : un ordre de grandeur plutôt qu\'une mesure exacte. Les vitesses impossibles (plus de 180 km/h) sont écartées.',
    ],
  },
  reaction_frappe: {
    title: 'Délai rebond → frappe',
    paragraphs: [
      'Temps moyen entre le dernier rebond de la balle (ou son passage du filet pour une volée) et votre frappe : le temps dont vous disposez pour jouer la balle.',
      'Un délai court signifie que vous prenez la balle tôt (volées, balles montantes) ; le minimum correspond à votre prise de balle la plus rapide du match.',
    ],
  },
  direction_possession: {
    title: 'Direction & Possession',
    paragraphs: [
      'Votre part des frappes de votre équipe (possession), et où retombent vos frappes vues depuis votre côté : vers la droite, au centre ou vers la gauche (d\'après l\'impact de la balle).',
      'La hauteur moyenne au-dessus du filet indique si votre jeu est plutôt offensif (bas) ou défensif (haut/lobs).',
    ],
  },
  analyse_avancee: {
    title: 'Analyse Avancée des Frappes',
    paragraphs: [
      ...(SHOW_STROKE_SIDE ? ['Part de vos frappes en coup droit et en revers, et votre main dominante.'] : ['Votre main dominante.']),
      'Qualité de contact (quand elle est mesurée) : part de frappes propres et distance moyenne entre la balle et votre poignet à l\'impact.',
      'Interceptions partenaire : nombre de fois où vous avez joué une balle juste après votre partenaire (deux frappes de suite de votre équipe).',
    ],
  },
  qualite_contact: {
    title: 'Qualité de Contact',
    paragraphs: [
      'Évaluation de la précision et de la qualité de chacune de vos frappes basée sur la trajectoire résultante.',
      'Un bon contact produit une trajectoire prévisible et contrôlée.',
    ],
  },
  ciblage: {
    title: 'Ciblage Adversaire',
    paragraphs: [
      'Répartition de vos frappes dirigées vers chaque adversaire (d\'après l\'impact de la balle et la position des adversaires).',
      'Identifiez votre stratégie de ciblage : visez-vous l\'adversaire le plus faible ou exploitez-vous les espaces entre eux ?',
    ],
  },
  contribution_positive: {
    title: 'Contribution Positive',
    paragraphs: [
      'Pourcentage des points du match gagnés par votre équipe alors que vous avez joué la dernière balle de l\'équipe : vos winners et les fautes adverses sur votre balle.',
      'Dans un match équilibré à 4, chaque joueur contribue environ 25% des points. Si vous dépassez ce seuil, votre impact est supérieur.',
    ],
  },
  contribution_negative: {
    title: 'Contribution Négative',
    paragraphs: [
      'Pourcentage des points du match perdus sur une de vos fautes : balle au filet ou dans votre camp, balle directe dans la vitre adverse ou dehors.',
      'Un faible pourcentage montre que vous jouez de manière régulière avec peu de fautes non forcées.',
    ],
  },
  comment_gagner: {
    title: 'Comment Vous Gagnez les Points',
    paragraphs: [
      'Répartition des points gagnés par votre équipe : vos winners, ceux de votre partenaire et les fautes de l\'adversaire.',
      'Un pourcentage élevé de winners montre un jeu offensif. Les erreurs adverses reflètent votre bonne pression défensive.',
      ...aboutUncertain('« Non déterminés » : points où la détection de l\'IA est douteuse (rebond collé à la vitre ou au filet, frappe adverse non vue…). Ils ne sont attribués à personne.'),
    ],
  },
  comment_perdre: {
    title: 'Comment Vous Perdez les Points',
    paragraphs: [
      'Répartition des points perdus par votre équipe : vos fautes au filet, vos balles directes dans la vitre adverse ou dehors, les fautes de votre partenaire et les winners adverses.',
      'Identifiez votre source principale de perte pour travailler spécifiquement sur cette faiblesse.',
      ...aboutUncertain('« Non déterminés » : points où la détection de l\'IA est douteuse. Ils ne sont comptés ni comme vos fautes ni comme winners adverses.'),
    ],
  },
  montees_filet: {
    title: 'Montées au Filet',
    paragraphs: [
      'Nombre de fois où vous êtes monté au filet et votre pourcentage de réussite.',
      'Vos montées au filet réussies mettent la pression sur l\'adversaire et raccourcissent les échanges.',
    ],
  },
  services_total: {
    title: 'Services',
    paragraphs: [
      'Nombre total de services que vous avez effectués pendant le match.',
      'Le pourcentage de winners indique vos aces et services non retournés par l\'adversaire.',
    ],
  },
  vitesse_service: {
    title: 'Vitesse Moyenne de Service',
    paragraphs: [
      'Votre vitesse de sortie moyenne au service, calculée à partir de la trajectoire de la balle après votre impact.',
      'La vitesse max correspond à votre service le plus rapide du match. D\'après le suivi de balle de l\'IA : un ordre de grandeur plutôt qu\'une mesure exacte.',
    ],
  },
  premier_deuxieme_service: {
    title: '1er / 2ème Service',
    paragraphs: [
      'Votre pourcentage de premiers services réussis (passant le filet et atterrissant dans la zone de service).',
      'Les 2èmes services sont comptés quand votre premier a échoué. Les fautes correspondent à vos doubles fautes.',
    ],
  },
  direction_service: {
    title: 'Direction du Service',
    paragraphs: [
      'Répartition de la direction de vos services : Au T (centre), Au Corps (sur le receveur), Au Mur (vers le mur latéral).',
      'Variez vos directions pour rendre votre service moins prévisible pour l\'adversaire. D\'après le suivi de balle de l\'IA : un ordre de grandeur plutôt qu\'une mesure exacte.',
    ],
  },
  retours_service: {
    title: 'Retours de Service',
    paragraphs: [
      'Le taux d\'erreurs au retour montre votre difficulté à renvoyer les services adverses.',
      'Le type de retour (plat, lob court, lob long) est déduit de la trajectoire de la balle ; il influence la suite de l\'échange.',
    ],
  },
  service_plus_un: {
    title: 'Service +1',
    paragraphs: [
      'Analyse de votre premier coup joué après votre service (le "+1"). Inclut votre pourcentage de montées au filet et votre vitesse moyenne après service.',
      'Le service +1 est crucial : un bon enchaînement vous permet de prendre l\'avantage dès le début de l\'échange.',
    ],
  },
  phases_cotes: {
    title: 'Phases & Côtés',
    paragraphs: [
      'Services match : vos points de service (le même total que la carte Services). Côté Deuce (droite) et côté Avantage (gauche) : ces mêmes points selon le côté d\'où vous avez servi, leur somme fait donc le total de vos services.',
      'Identifiez si vous êtes plus performant d\'un côté que de l\'autre.',
    ],
  },
  structure_rallies: {
    title: 'Structure des Rallies',
    paragraphs: [
      'Nombre moyen et maximum d\'échanges (passages du filet) par point, et part des points courts (3 échanges ou moins) et longs (plus de 6).',
      'Des points longs demandent plus d\'endurance ; des points courts montrent un jeu qui conclut vite. L\'IA peut manquer des passages du filet.',
    ],
  },
  metriques_cles: {
    title: '6 Métriques Clés',
    paragraphs: [
      'Radar comparant vos 6 indicateurs à ceux de votre partenaire et à la moyenne des 4 joueurs : contrôle du service, puissance en attaque, agressivité des coups, espaces non couverts, couverture du terrain et vitesse de service.',
      'Les échelles de 0 à 100 sont indicatives : leurs formules ne sont pas encore validées sur des matchs annotés.',
    ],
  },
  stats_match: {
    title: 'Stats du Match',
    paragraphs: [
      'Statistiques complètes du match au format Grand Slam, réparties en 3 catégories : Match (points gagnés), Service (efficacité au service), Retour (efficacité en retour).',
      'Chaque barre compare votre équipe avec l\'équipe adverse. Le pourcentage indique le taux de réussite.',
      ...aboutUncertain('L\'IA ne voit pas toujours tout (rebond, vitre ou frappe manqués) : les points incertains comptent dans le score, mais pas dans les aces ni les doubles fautes.'),
    ],
  },
  distance_partenaires: {
    title: 'Distance Entre Partenaires',
    paragraphs: [
      'Distance moyenne entre vous et votre partenaire au cours du match.',
      'La zone optimale (5 à 7 m entre les deux partenaires) indique un bon positionnement coordonné. Trop proches = vulnérables aux angles, trop loin = espaces au centre.',
    ],
  },
  efforts: {
    title: 'Qui Fait Le Plus D\'Efforts ?',
    paragraphs: [
      'Comparaison de la charge physique entre les 4 joueurs : distance parcourue, vitesse moyenne et nombre de sprints.',
      'Vérifiez si l\'effort est bien réparti au sein de votre équipe et de l\'équipe adverse.',
    ],
  },
  coordination: {
    title: 'Coordination Spatiale',
    paragraphs: [
      'Analyse de la synchronisation de vos mouvements avec votre partenaire.',
      'Une bonne coordination signifie que vous vous déplacez de manière complémentaire pour couvrir tout le terrain ensemble.',
    ],
  },
  meilleures_stats: {
    title: 'Vos Meilleures Stats',
    paragraphs: [
      'Les 3 indicateurs où vous avez le mieux performé dans ce match, avec une évaluation qualitative.',
      'Chaque indicateur est comparé à une moyenne de référence pour évaluer votre niveau.',
    ],
  },
  progression: {
    title: 'Progression sur les 10 Derniers Matchs',
    paragraphs: [
      'Évolution de vos performances sur vos derniers matchs analysés. Nécessite plusieurs matchs pour afficher les tendances.',
      'Identifiez vos axes de progression et les régressions à corriger.',
    ],
  },
  coach_ia: {
    title: 'Conseils du Coach IA',
    paragraphs: [
      'Analyse automatique par intelligence artificielle de vos points forts et de vos axes d\'amélioration.',
      'Les conseils sont personnalisés en fonction de vos données réelles du match et proposent un programme d\'exercices adapté pour vous.',
    ],
  },
  vitesse_avancee: {
    title: 'Vitesse Avancée (P98)',
    paragraphs: [
      'Le percentile 98 (P98) représente la vitesse que vous avez atteinte dans les 2% de vos moments les plus rapides du match.',
      'C\'est un indicateur de votre capacité explosive, plus fiable que la vitesse max qui peut être ponctuelle.',
    ],
  },
};
