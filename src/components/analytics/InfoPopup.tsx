import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Info, BookOpen, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface InfoPopupProps {
  title: string;
  paragraphs: string[];
  variant?: 'banner' | 'inline';
}

export function InfoPopup({ title, paragraphs, variant = 'banner' }: InfoPopupProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  return (
    <>
      <button
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        className={`rounded-full p-0.5 transition-all cursor-pointer ${
          variant === 'banner'
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground'
        }`}
        aria-label={`Info: ${title}`}
      >
        <Info className="w-3.5 h-3.5" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/30 p-4"
              onClick={() => setOpen(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-[calc(100vw-2rem)] sm:max-w-sm bg-card border border-border rounded-xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Détails</span>
                  </div>
                  <button
                    onClick={() => setOpen(false)}
                    className="rounded-full p-0.5 bg-white/20 hover:bg-white/30 text-white transition-all cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
                  <h4 className="text-sm font-bold text-foreground">{title}</h4>
                  {paragraphs.map((p, i) => (
                    <p key={i} className="text-xs leading-relaxed text-muted-foreground">{p}</p>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}

export const SECTION_INFO: Record<string, { title: string; paragraphs: string[] }> = {
  heatmap: {
    title: 'Heatmap Terrain',
    paragraphs: [
      'Visualisation de votre position sur le terrain pendant le match. Les zones chaudes (rouge/jaune) montrent où vous avez passé le plus de temps.',
      'Les points colorés représentent vos impacts de balle classés par type : retour direct, rebond au sol, balle au filet, ou directe vitre.',
    ],
  },
  statut_frappes: {
    title: 'Statut des Frappes',
    paragraphs: [
      'Répartition de vos frappes selon leur résultat : retour direct (volée), rebond au sol, balle au filet (faute), ou directe vitre.',
      'Cherchez à maximiser vos retours directs et rebonds, tout en minimisant les balles au filet.',
    ],
  },
  valides_fautes: {
    title: 'Balles Valides vs Fautes',
    paragraphs: [
      'Ratio entre vos balles en jeu (qui passent le filet et restent dans le terrain) et vos fautes directes (balles au filet, hors terrain).',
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
      'Votre vitesse moyenne est dérivée de cette distance divisée par le temps de jeu effectif.',
    ],
  },
  vitesse: {
    title: 'Vitesse',
    paragraphs: [
      'Votre vitesse maximale atteinte pendant le match et votre vitesse moyenne sur l\'ensemble du jeu.',
      'Vos pics de vitesse correspondent généralement à vos sprints pour rattraper des balles ou monter au filet.',
    ],
  },
  surface: {
    title: 'Surface Couverte',
    paragraphs: [
      'Pourcentage de la surface du terrain que vous avez couvert pendant le match.',
      'Une couverture élevée montre que vous êtes mobile et que vous contrôlez bien votre espace de jeu.',
    ],
  },
  distance_filet: {
    title: 'Distance au Filet',
    paragraphs: [
      'Votre distance moyenne par rapport au filet. Elle indique votre style de jeu dominant : fond de court, mi-court, ou filet.',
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
      'Distribution de votre temps passé dans chaque zone : Attaque (proche du filet), Défense (fond de court), Transition (zone intermédiaire).',
      'Cette répartition reflète votre style de jeu et votre positionnement tactique.',
    ],
  },
  evolution_position: {
    title: 'Évolution Position',
    paragraphs: [
      'Graphique montrant comment votre position sur le terrain a évolué au fil du match.',
      'Vous pouvez identifier vos changements de stratégie ou les phases où la fatigue a impacté votre placement.',
    ],
  },
  intensite: {
    title: 'Intensité de Jeu',
    paragraphs: [
      'Votre score global d\'intensité calculé à partir de votre vitesse, vos accélérations, vos sprints et votre charge physique.',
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
    title: 'Charge Physique (Player Load)',
    paragraphs: [
      'Votre Player Load est un indicateur de la charge mécanique totale que vous avez subie, calculé à partir des variations d\'accélération dans les 3 axes.',
      'Plus votre Player Load est élevé, plus votre effort physique global a été important. Utile pour gérer votre fatigue.',
    ],
  },
  acceleration: {
    title: 'Accélération & Décélération',
    paragraphs: [
      'Nombre de vos accélérations (augmentation soudaine de vitesse) et décélérations (freinages) détectées pendant le match.',
      'Un nombre élevé de changements de rythme montre que vous avez un jeu dynamique avec beaucoup de transitions offensives/défensives.',
    ],
  },
  temps_reaction: {
    title: 'Temps de Réaction',
    paragraphs: [
      'Votre temps moyen entre l\'impact de balle adverse et votre première réaction motrice.',
      'Un temps de réaction court est essentiel pour la volée et le jeu au filet. Le minimum indique votre meilleure réactivité du match.',
    ],
  },
  fatigue: {
    title: 'Fatigue',
    paragraphs: [
      'Évolution de votre fatigue au cours du match, basée sur la diminution de votre vitesse moyenne et de la fréquence de vos sprints.',
      'Une courbe montante indique que votre fatigue augmente. Maintenir un niveau stable le plus longtemps possible est un signe de bonne préparation.',
    ],
  },
  trajectoires: {
    title: 'Trajectoires & Cibles Adverses',
    paragraphs: [
      'Visualisation de toutes vos trajectoires de frappe sur le terrain. Les couleurs indiquent le type de résultat.',
      'Identifiez vos schémas de jeu, les zones que vous ciblez le plus et vos tendances tactiques.',
    ],
  },
  repartition_frappes: {
    title: 'Répartition des Frappes',
    paragraphs: [
      'Distribution de vos frappes selon la zone du terrain d\'où vous les effectuez : fond de court, mi-court, ou au filet.',
      'Montre votre positionnement offensif/défensif au moment où vous frappez la balle.',
    ],
  },
  vitesse_frappe: {
    title: 'Vitesse de Frappe',
    paragraphs: [
      'Votre vitesse moyenne et maximale de sortie de balle après la frappe. Le max (Smash) représente votre frappe la plus puissante.',
      'La vitesse de frappe dépend du type de coup : smash > bandeja > volée > lob.',
    ],
  },
  reaction_frappe: {
    title: 'Réaction',
    paragraphs: [
      'Votre temps de réaction moyen entre la frappe adverse et votre réponse.',
      'Le temps minimum correspond à votre meilleur réflexe du match, généralement lors d\'échanges rapides au filet.',
    ],
  },
  direction_possession: {
    title: 'Direction & Possession',
    paragraphs: [
      'Répartition de la direction de vos frappes (côté drive, côté revers, centre) et votre pourcentage de possession de balle.',
      'La hauteur moyenne au-dessus du filet indique si votre jeu est plutôt offensif (bas) ou défensif (haut/lobs).',
    ],
  },
  analyse_avancee: {
    title: 'Analyse Avancée des Frappes',
    paragraphs: [
      'Analyse détaillée combinant votre vitesse, direction et zone d\'impact pour chaque frappe.',
      'Identifiez vos patterns récurrents et les zones de faiblesse dans votre jeu.',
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
      'Analyse de la répartition de vos frappes dirigées vers chaque adversaire.',
      'Identifiez votre stratégie de ciblage : visez-vous l\'adversaire le plus faible ou exploitez-vous les espaces entre eux ?',
    ],
  },
  contribution_positive: {
    title: 'Contribution Positive',
    paragraphs: [
      'Pourcentage de points gagnés grâce à votre action directe (winners et erreurs que vous avez provoquées chez l\'adversaire).',
      'Dans un match équilibré à 4, chaque joueur contribue environ 25% des points. Si vous dépassez ce seuil, votre impact est supérieur.',
    ],
  },
  contribution_negative: {
    title: 'Contribution Négative',
    paragraphs: [
      'Pourcentage de points perdus à cause de vos fautes directes.',
      'Un faible pourcentage montre que vous jouez de manière régulière avec peu de fautes non forcées.',
    ],
  },
  comment_gagner: {
    title: 'Comment Vous Gagnez les Points',
    paragraphs: [
      'Répartition entre vos winners (coups gagnants) et les erreurs forcées que vous avez provoquées chez l\'adversaire.',
      'Un pourcentage élevé de winners montre un jeu offensif. Les erreurs adverses reflètent votre bonne pression défensive.',
    ],
  },
  comment_perdre: {
    title: 'Comment Vous Perdez les Points',
    paragraphs: [
      'Répartition de vos fautes : balles au filet, balles directes au mur (fond ou latéraux), et autres fautes.',
      'Identifiez votre source principale de perte pour travailler spécifiquement sur cette faiblesse.',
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
      'La vitesse max correspond à votre service le plus rapide du match.',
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
      'Variez vos directions pour rendre votre service moins prévisible pour l\'adversaire.',
    ],
  },
  retours_service: {
    title: 'Retours de Service',
    paragraphs: [
      'Analyse de la qualité de vos retours de service. Le taux d\'erreurs au retour montre votre difficulté à renvoyer les services adverses.',
      'Le type de retour (lob, drive, amortie) influence la suite de l\'échange.',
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
      'Répartition des points que vous avez joués côté Deuce (droite) et côté Avantage (gauche).',
      'Identifiez si vous êtes plus performant d\'un côté que de l\'autre.',
    ],
  },
  structure_rallies: {
    title: 'Structure des Rallies',
    paragraphs: [
      'Analyse de la raison de fin de chaque rally : balle perdue, fin de vidéo, etc.',
      'Comprendre comment vos points se terminent vous aide à adapter votre tactique de jeu.',
    ],
  },
  metriques_cles: {
    title: '6 Métriques Clés',
    paragraphs: [
      'Radar comparant les 6 indicateurs clés entre votre équipe et l\'équipe adverse : Service, Retour, Précision, Puissance, Mobilité et Consistance.',
      'Plus votre zone colorée est large, meilleure est la performance de votre équipe dans cette dimension.',
    ],
  },
  stats_match: {
    title: 'Stats du Match',
    paragraphs: [
      'Statistiques complètes du match au format Grand Slam, réparties en 3 catégories : Match (points gagnés), Service (efficacité au service), Retour (efficacité en retour).',
      'Chaque barre compare votre équipe avec l\'équipe adverse. Le pourcentage indique le taux de réussite.',
    ],
  },
  distance_partenaires: {
    title: 'Distance Entre Partenaires',
    paragraphs: [
      'Distance moyenne entre vous et votre partenaire au cours du match.',
      'La zone optimale (entre les seuils) indique un bon positionnement coordonné. Trop proches = vulnérables aux angles, trop loin = espaces au centre.',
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
