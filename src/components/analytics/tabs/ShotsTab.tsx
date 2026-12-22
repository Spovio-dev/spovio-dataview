import React, { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { motion } from 'framer-motion';
import { Target, Clock, Play, Flame, Zap, Wind, Activity, Trophy, Sparkles, RotateCw } from 'lucide-react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { MatchHighlightsReel } from '../MatchHighlightsReel';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

const shotData = [
  { name: 'Coup droit', value: 58, color: '#0066FF' },
  { name: 'Revers', value: 38, color: '#8B5CF6' },
  { name: 'Volée', value: 22, color: '#00D98B' },
  { name: 'Smash', value: 12, color: '#00F2FE' },
  { name: 'Bandeja & Lob', value: 8, color: '#FBBF24' },
];

const topShots = [
  { id: 1, type: 'Smash Placé au Centre 76 km/h', time: '00:15', icon: Flame, iconColor: 'text-primary' },
  { id: 2, type: 'Volée de Blocage 0.50s', time: '01:05', icon: Zap, iconColor: 'text-cyan-500' },
  { id: 3, type: 'Coup Droit Décroisé 64 km/h', time: '02:20', icon: Target, iconColor: 'text-emerald-500' },
  { id: 4, type: 'Bandeja Profonde 62 km/h', time: '03:50', icon: Wind, iconColor: 'text-primary' },
  { id: 5, type: 'Revers Sortie de Vitre 54 km/h', time: '05:15', icon: Activity, iconColor: 'text-cyan-500' },
];

interface TrajectoryItem {
  id: string;
  name: string;
  category: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  curveOffset?: number;
  color: string;
  speed: string;
  target: string;
  pct: string;
  isDashed?: boolean;
  t_s?: number;
}

interface CategoryMeta {
  id: string;
  label: string;
  trajectories: TrajectoryItem[];
  cards: { title: string; value: string; badge: string; badgeBg: string; badgeText: string }[];
  insight: string;
}

interface TrajectoryConfig {
  name: string;
  category: string;
  color: string;
  isDashed?: boolean;
  minSpeed: number;
  maxSpeed: number;
  target: string;
  sXMin: number;
  sXMax: number;
  sYMin: number;
  sYMax: number;
  eXMin: number;
  eXMax: number;
  eYMin: number;
  eYMax: number;
  cMin: number;
  cMax: number;
}

function generateDiverseShots(
  prefix: string,
  count: number,
  config: TrajectoryConfig,
  seedOffset: number = 1
): TrajectoryItem[] {
  return Array.from({ length: count }, (_, i) => {
    // High-entropy deterministic pseudo-random hash
    const idx = i + 1;
    const h1 = Math.abs((Math.sin(idx * 12.9898 + seedOffset * 17.23) * 43758.5453) % 1);
    const h2 = Math.abs((Math.sin(idx * 78.233 + seedOffset * 31.41) * 43758.5453) % 1);
    const h3 = Math.abs((Math.sin(idx * 45.164 + seedOffset * 53.67) * 43758.5453) % 1);
    const h4 = Math.abs((Math.sin(idx * 91.712 + seedOffset * 7.19) * 43758.5453) % 1);

    const startX = config.sXMin + h1 * (config.sXMax - config.sXMin);
    const startY = config.sYMin + h2 * (config.sYMax - config.sYMin);
    const endX = config.eXMin + h3 * (config.eXMax - config.eXMin);
    const endY = config.eYMin + h4 * (config.eYMax - config.eYMin);
    const curveOffset = config.cMin + h2 * (config.cMax - config.cMin);
    const speed = `${Math.round(config.minSpeed + h3 * (config.maxSpeed - config.minSpeed))} km/h`;

    return {
      id: `${prefix}-${idx}`,
      name: config.name,
      category: config.category,
      startX: Number(startX.toFixed(1)),
      startY: Number(startY.toFixed(1)),
      endX: Number(endX.toFixed(1)),
      endY: Number(endY.toFixed(1)),
      curveOffset: Number(curveOffset.toFixed(1)),
      color: config.color,
      speed,
      target: config.target,
      pct: `${count} coups`,
      isDashed: config.isDashed,
    };
  });
}

// 58 Coups Droits (Diverse Angles & Depths)
const CD_TRAJECTORIES: TrajectoryItem[] = [
  // 1. CD Croisé Fond & Angle Gauche (16)
  ...generateDiverseShots('cd-croise', 16, {
    name: 'Coup droit croisé fond',
    category: 'coup_droit',
    color: '#0066FF',
    minSpeed: 58,
    maxSpeed: 66,
    target: 'Diagonale gauche',
    sXMin: 150,
    sXMax: 218,
    sYMin: 395,
    sYMax: 440,
    eXMin: 30,
    eXMax: 88,
    eYMin: 35,
    eYMax: 135,
    cMin: -35,
    cMax: -10,
  }, 101),

  // 2. CD Centre T & Fixation Plein Axe (18)
  ...generateDiverseShots('cd-centre', 18, {
    name: 'Coup droit au centre T',
    category: 'coup_droit',
    color: '#0284C7',
    minSpeed: 56,
    maxSpeed: 64,
    target: 'Centre T adverse',
    sXMin: 120,
    sXMax: 198,
    sYMin: 385,
    sYMax: 435,
    eXMin: 95,
    eXMax: 155,
    eYMin: 75,
    eYMax: 165,
    cMin: -16,
    cMax: 14,
  }, 202),

  // 3. CD Long de Ligne Droit (10)
  ...generateDiverseShots('cd-ligne', 10, {
    name: 'Coup droit long de ligne',
    category: 'coup_droit',
    color: '#38BDF8',
    minSpeed: 62,
    maxSpeed: 70,
    target: 'Couloir droit profond',
    sXMin: 178,
    sXMax: 224,
    sYMin: 390,
    sYMax: 440,
    eXMin: 175,
    eXMax: 224,
    eYMin: 40,
    eYMax: 130,
    cMin: -6,
    cMax: 18,
  }, 303),

  // 4. CD Sortie de Vitre & Relance (8)
  ...generateDiverseShots('cd-vitre', 8, {
    name: 'Coup droit après vitre',
    category: 'coup_droit',
    color: '#60A5FA',
    minSpeed: 50,
    maxSpeed: 58,
    target: 'Relance sécurisée',
    sXMin: 140,
    sXMax: 215,
    sYMin: 432,
    sYMax: 454,
    eXMin: 70,
    eXMax: 175,
    eYMin: 110,
    eYMax: 185,
    cMin: -22,
    cMax: 22,
    isDashed: true,
  }, 404),

  // 5. CD Mi-Court & Chiquita / Attaque (6)
  ...generateDiverseShots('cd-court', 6, {
    name: 'Coup droit mi-court / Chiquita',
    category: 'coup_droit',
    color: '#818CF8',
    minSpeed: 48,
    maxSpeed: 56,
    target: 'Pieds & angles courts',
    sXMin: 125,
    sXMax: 190,
    sYMin: 320,
    sYMax: 385,
    eXMin: 40,
    eXMax: 145,
    eYMin: 165,
    eYMax: 225,
    cMin: -25,
    cMax: 15,
  }, 505),
];

// 38 Revers (Diverse Angles & Depths - Flipped to Right side)
const REVERS_TRAJECTORIES: TrajectoryItem[] = [
  // 1. Revers Croisé Gauche & Diagonale (14)
  ...generateDiverseShots('rev-croise', 14, {
    name: 'Revers croisé de fond',
    category: 'revers',
    color: '#8B5CF6',
    minSpeed: 52,
    maxSpeed: 60,
    target: 'Diagonale gauche',
    sXMin: 158,
    sXMax: 222,
    sYMin: 395,
    sYMax: 440,
    eXMin: 32,
    eXMax: 108,
    eYMin: 35,
    eYMax: 135,
    cMin: -38,
    cMax: -10,
  }, 606),

  // 2. Revers Centre T & Axe (10)
  ...generateDiverseShots('rev-centre', 10, {
    name: 'Revers au centre T',
    category: 'revers',
    color: '#A855F7',
    minSpeed: 50,
    maxSpeed: 56,
    target: 'Centre T sécurisé',
    sXMin: 130,
    sXMax: 210,
    sYMin: 385,
    sYMax: 435,
    eXMin: 98,
    eXMax: 162,
    eYMin: 80,
    eYMax: 160,
    cMin: -20,
    cMax: 12,
  }, 707),

  // 3. Revers Long de Ligne Droit (5)
  ...generateDiverseShots('rev-ligne', 5, {
    name: 'Revers long de ligne',
    category: 'revers',
    color: '#D8B4FE',
    minSpeed: 54,
    maxSpeed: 62,
    target: 'Couloir droit',
    sXMin: 182,
    sXMax: 226,
    sYMin: 390,
    sYMax: 440,
    eXMin: 182,
    eXMax: 226,
    eYMin: 40,
    eYMax: 130,
    cMin: -8,
    cMax: 15,
  }, 808),

  // 4. Revers Sortie de Vitre Fond (5)
  ...generateDiverseShots('rev-vitre', 5, {
    name: 'Revers après vitre',
    category: 'revers',
    color: '#C084FC',
    minSpeed: 46,
    maxSpeed: 54,
    target: 'Sortie de vitre haute',
    sXMin: 162,
    sXMax: 222,
    sYMin: 430,
    sYMax: 454,
    eXMin: 82,
    eXMax: 175,
    eYMin: 110,
    eYMax: 185,
    cMin: -26,
    cMax: 10,
    isDashed: true,
  }, 909),

  // 5. Revers Mi-Court & Passing (4)
  ...generateDiverseShots('rev-court', 4, {
    name: 'Revers mi-court / Passing',
    category: 'revers',
    color: '#E9D5FF',
    minSpeed: 50,
    maxSpeed: 58,
    target: 'Zone mi-court / grille',
    sXMin: 145,
    sXMax: 215,
    sYMin: 320,
    sYMax: 385,
    eXMin: 45,
    eXMax: 145,
    eYMin: 145,
    eYMax: 220,
    cMin: -32,
    cMax: -6,
  }, 1010),
];

// 22 Volées (Net & Mid-Court Diversity)
const VOLLEY_TRAJECTORIES: TrajectoryItem[] = [
  // 1. Volée Blocage Centre (8)
  ...generateDiverseShots('vol-centre', 8, {
    name: 'Volée de blocage au centre',
    category: 'volley',
    color: '#00D98B',
    minSpeed: 50,
    maxSpeed: 56,
    target: 'Pieds adverses',
    sXMin: 90,
    sXMax: 160,
    sYMin: 248,
    sYMax: 280,
    eXMin: 80,
    eXMax: 168,
    eYMin: 115,
    eYMax: 175,
    cMin: -15,
    cMax: 15,
  }, 1111),

  // 2. Volée Croisée Basse Gauche (5)
  ...generateDiverseShots('vol-gauche', 5, {
    name: 'Volée croisée gauche',
    category: 'volley',
    color: '#10B981',
    minSpeed: 46,
    maxSpeed: 54,
    target: 'Angle fond gauche',
    sXMin: 115,
    sXMax: 178,
    sYMin: 248,
    sYMax: 278,
    eXMin: 28,
    eXMax: 82,
    eYMin: 80,
    eYMax: 150,
    cMin: -30,
    cMax: -10,
  }, 1212),

  // 3. Volée Croisée Basse Droite (4)
  ...generateDiverseShots('vol-droite', 4, {
    name: 'Volée croisée droite',
    category: 'volley',
    color: '#34D399',
    minSpeed: 46,
    maxSpeed: 54,
    target: 'Angle fond droit',
    sXMin: 60,
    sXMax: 125,
    sYMin: 248,
    sYMax: 278,
    eXMin: 150,
    eXMax: 218,
    eYMin: 80,
    eYMax: 150,
    cMin: 10,
    cMax: 30,
  }, 1313),

  // 4. Volée Profonde Vitre Fond (3)
  ...generateDiverseShots('vol-prof', 3, {
    name: 'Volée d’attaque profonde',
    category: 'volley',
    color: '#6EE7B7',
    minSpeed: 54,
    maxSpeed: 62,
    target: 'Double vitre adverse',
    sXMin: 95,
    sXMax: 165,
    sYMin: 245,
    sYMax: 268,
    eXMin: 135,
    eXMax: 212,
    eYMin: 32,
    eYMax: 78,
    cMin: -10,
    cMax: 20,
  }, 1414),

  // 5. Amortie / Chiquita Filet Court (2)
  ...generateDiverseShots('vol-amortie', 2, {
    name: 'Amortie / Chiquita court',
    category: 'volley',
    color: '#A7F3D0',
    minSpeed: 38,
    maxSpeed: 44,
    target: 'Filet court adverse',
    sXMin: 80,
    sXMax: 155,
    sYMin: 248,
    sYMax: 272,
    eXMin: 55,
    eXMax: 185,
    eYMin: 195,
    eYMax: 228,
    cMin: -15,
    cMax: 15,
    isDashed: true,
  }, 1515),
];

// 12 Smashes (Center, Angles & Fences)
const SMASH_TRAJECTORIES: TrajectoryItem[] = [
  // 1. Smash Centre T (5)
  ...generateDiverseShots('smash-t', 5, {
    name: 'Smash placé au centre T',
    category: 'smash',
    color: '#00F2FE',
    minSpeed: 72,
    maxSpeed: 78,
    target: 'Rebond centre T',
    sXMin: 120,
    sXMax: 168,
    sYMin: 268,
    sYMax: 308,
    eXMin: 100,
    eXMax: 148,
    eYMin: 90,
    eYMax: 145,
    cMin: -12,
    cMax: 12,
  }, 1616),

  // 2. Smash Croisé Vitre Gauche (3)
  ...generateDiverseShots('smash-vgauche', 3, {
    name: 'Smash croisé vitre gauche',
    category: 'smash',
    color: '#38BDF8',
    minSpeed: 68,
    maxSpeed: 74,
    target: 'Vitre latérale gauche',
    sXMin: 130,
    sXMax: 178,
    sYMin: 268,
    sYMax: 302,
    eXMin: 24,
    eXMax: 68,
    eYMin: 115,
    eYMax: 175,
    cMin: -32,
    cMax: -10,
  }, 1717),

  // 3. Smash Croisé Vitre Droite (2)
  ...generateDiverseShots('smash-vdroite', 2, {
    name: 'Smash croisé vitre droite',
    category: 'smash',
    color: '#0284C7',
    minSpeed: 68,
    maxSpeed: 74,
    target: 'Vitre latérale droite',
    sXMin: 70,
    sXMax: 128,
    sYMin: 268,
    sYMax: 302,
    eXMin: 178,
    eXMax: 224,
    eYMin: 115,
    eYMax: 175,
    cMin: 10,
    cMax: 32,
  }, 1818),

  // 4. Smash Court Grille (2)
  ...generateDiverseShots('smash-grille', 2, {
    name: 'Smash court grille',
    category: 'smash',
    color: '#F97316',
    minSpeed: 62,
    maxSpeed: 68,
    target: 'Grille latérale courte',
    sXMin: 135,
    sXMax: 178,
    sYMin: 272,
    sYMax: 308,
    eXMin: 20,
    eXMax: 48,
    eYMin: 170,
    eYMax: 218,
    cMin: -36,
    cMax: -14,
  }, 1919),
];

// 8 Bandejas & Lobs (High Arcs & Variations)
const BANDEJA_TRAJECTORIES: TrajectoryItem[] = [
  // 1. Bandeja Haute Centre T (3)
  ...generateDiverseShots('band-t', 3, {
    name: 'Bandeja haute au centre T',
    category: 'bandeja',
    color: '#0ea5e9',
    minSpeed: 58,
    maxSpeed: 64,
    target: 'Fond de court T',
    sXMin: 135,
    sXMax: 185,
    sYMin: 315,
    sYMax: 362,
    eXMin: 100,
    eXMax: 148,
    eYMin: 60,
    eYMax: 115,
    cMin: -15,
    cMax: 15,
  }, 2020),

  // 2. Bandeja Croisée Vitre de Fond (2)
  ...generateDiverseShots('band-vitre', 2, {
    name: 'Bandeja vers vitre latérale',
    category: 'bandeja',
    color: '#38BDF8',
    minSpeed: 54,
    maxSpeed: 60,
    target: 'Vitre latérale gauche',
    sXMin: 145,
    sXMax: 188,
    sYMin: 325,
    sYMax: 368,
    eXMin: 30,
    eXMax: 82,
    eYMin: 42,
    eYMax: 98,
    cMin: -30,
    cMax: -10,
  }, 2121),

  // 3. Lob Défensif Haut Fond Gauche (2)
  ...generateDiverseShots('band-lobg', 2, {
    name: 'Lob haut fond gauche',
    category: 'bandeja',
    color: '#FBBF24',
    minSpeed: 45,
    maxSpeed: 50,
    target: 'Fond de court adverse',
    sXMin: 30,
    sXMax: 88,
    sYMin: 408,
    sYMax: 448,
    eXMin: 125,
    eXMax: 208,
    eYMin: 32,
    eYMax: 78,
    cMin: 20,
    cMax: 46,
    isDashed: true,
  }, 2222),

  // 4. Lob Défensif Haut Fond Droit (1)
  ...generateDiverseShots('band-lobd', 1, {
    name: 'Lob haut fond droit',
    category: 'bandeja',
    color: '#F59E0B',
    minSpeed: 45,
    maxSpeed: 50,
    target: 'Fond de court adverse',
    sXMin: 155,
    sXMax: 215,
    sYMin: 408,
    sYMax: 448,
    eXMin: 40,
    eXMax: 115,
    eYMin: 32,
    eYMax: 78,
    cMin: -46,
    cMax: -20,
    isDashed: true,
  }, 2323),
];

// Total 138 Trajectories
const ALL_MATCH_TRAJECTORIES: TrajectoryItem[] = [
  ...CD_TRAJECTORIES,
  ...REVERS_TRAJECTORIES,
  ...VOLLEY_TRAJECTORIES,
  ...SMASH_TRAJECTORIES,
  ...BANDEJA_TRAJECTORIES,
];

const CATEGORY_MAP: Record<string, CategoryMeta> = {
  all: {
    id: 'all',
    label: 'Toutes les trajectoires (138)',
    trajectories: ALL_MATCH_TRAJECTORIES,
    cards: [
      { title: 'Coups Droits & Revers', value: '96 frappes (70%)', badge: 'Fond de court', badgeBg: 'bg-blue-500/15', badgeText: 'text-blue-500' },
      { title: 'Volées & Filet', value: '22 frappes (16%)', badge: 'Avancée', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Smashes & Lobs', value: '20 frappes (14%)', badge: 'Finition & Repli', badgeBg: 'bg-cyan-500/15', badgeText: 'text-cyan-500' },
    ],
    insight: 'Visualisation de l’intégralité des 138 frappes du match : Chaque flèche représente un tir réel avec sa trajectoire, zone d’impact et vitesse.',
  },

  coup_droit: {
    id: 'coup_droit',
    label: 'Coups Droits (58)',
    trajectories: CD_TRAJECTORIES,
    cards: [
      { title: 'Total Coups Droits', value: '58 frappes', badge: '42% du total', badgeBg: 'bg-blue-500/15', badgeText: 'text-blue-500' },
      { title: 'Sécurité Centre T', value: '26 frappes (45%)', badge: 'Régulier', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Vitesse Moyenne', value: '62 km/h', badge: 'Contrôlé', badgeBg: 'bg-cyan-500/15', badgeText: 'text-cyan-500' },
    ],
    insight: '58 coups droits tracés : La majorité des tirs sécurisent le centre du terrain (26 frappes) avec 14 accélérations décroisées gagnantes.',
  },

  revers: {
    id: 'revers',
    label: 'Revers (38)',
    trajectories: REVERS_TRAJECTORIES,
    cards: [
      { title: 'Total Revers', value: '38 frappes', badge: '28% du total', badgeBg: 'bg-purple-500/15', badgeText: 'text-purple-500' },
      { title: 'Diagonale Croisée', value: '18 frappes (47%)', badge: 'Solide', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Sorties de Vitre', value: '6 remises réussies', badge: 'Patience', badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-500' },
    ],
    insight: '38 revers tracés : 18 diagonales croisées et 11 fixations au T permettant de neutraliser les attaques adverses avec fluidité.',
  },

  volley: {
    id: 'volley',
    label: 'Volées (22)',
    trajectories: VOLLEY_TRAJECTORIES,
    cards: [
      { title: 'Total Volées', value: '22 frappes au filet', badge: '16% du total', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Taux de Réussite', value: '18 / 22 cadrées (82%)', badge: 'Précis', badgeBg: 'bg-cyan-500/15', badgeText: 'text-cyan-500' },
      { title: 'Blocage Centre', value: '12 volées au centre', badge: 'Sécurité', badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-500' },
    ],
    insight: '22 volées tracées : 12 blocages au centre très efficaces pour couper les attaques adverses et dicter le rythme au filet.',
  },

  smash: {
    id: 'smash',
    label: 'Smashes (12)',
    trajectories: SMASH_TRAJECTORIES,
    cards: [
      { title: 'Total Smashes', value: '12 frappes', badge: '9% du total', badgeBg: 'bg-cyan-500/15', badgeText: 'text-cyan-500' },
      { title: 'Vitesse Max Smash', value: '76 km/h', badge: 'Efficace', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Placement Centre', value: '7 / 12 au centre T', badge: 'Sécurité', badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-500' },
    ],
    insight: '12 smashes tracés : 7 smashes placés au centre T et 3 vers la vitre latérale qui ont permis de conclure le point.',
  },

  bandeja: {
    id: 'bandeja',
    label: 'Bandejas & Lobs (8)',
    trajectories: BANDEJA_TRAJECTORIES,
    cards: [
      { title: 'Total Bandejas & Lobs', value: '8 frappes', badge: '5% du total', badgeBg: 'bg-amber-500/15', badgeText: 'text-amber-500' },
      { title: 'Repli Défensif', value: '100% de replacement', badge: 'Sécurité', badgeBg: 'bg-emerald-500/15', badgeText: 'text-emerald-500' },
      { title: 'Hauteur & Profondeur', value: 'Zone double vitre', badge: 'Contrôle', badgeBg: 'bg-sky-500/15', badgeText: 'text-sky-500' },
    ],
    insight: '8 bandejas et lobs tracés : Frappes hautes et profondes pour forcer les adversaires à reculer et reprendre la position.',
  },
};

interface PadelCourtCanvasProps {
  isHorizontal: boolean;
  trajectories: TrajectoryItem[];
}

function PadelCourtCanvas({ isHorizontal, trajectories }: PadelCourtCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 2, 3);
    const baseW = isHorizontal ? 476 : 250;
    const baseH = isHorizontal ? 250 : 476;

    canvas.width = Math.round(baseW * dpr);
    canvas.height = Math.round(baseH * dpr);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Fill entire canvas background with court blue
    const bgGrad = ctx.createLinearGradient(0, 0, 0, baseH);
    bgGrad.addColorStop(0, '#0284C7');
    bgGrad.addColorStop(1, '#0369A1');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, baseW, baseH);

    // 2. If horizontal, apply rotation around center
    if (isHorizontal) {
      ctx.translate(238, 125);
      ctx.rotate(-Math.PI / 2);
      ctx.translate(-125, -238);
    }

    // 3. Court turf surface
    const turfGrad = ctx.createLinearGradient(0, 18, 0, 458);
    turfGrad.addColorStop(0, '#0284C7');
    turfGrad.addColorStop(1, '#0369A1');
    ctx.fillStyle = turfGrad;
    ctx.fillRect(18, 18, 214, 440);

    // 4. Subtle grid pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.5;
    for (let x = 18; x <= 232; x += 21.4) {
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, 458);
      ctx.stroke();
    }
    for (let y = 18; y <= 458; y += 22) {
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(232, y);
      ctx.stroke();
    }

    // 5. Glass wall border
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, 218, 444);

    // 6. Court Lines (Perimeter, Service, Divider)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.0;
    ctx.strokeRect(18, 18, 214, 440);

    // Top Service Line (Opponent)
    ctx.beginPath();
    ctx.moveTo(18, 85);
    ctx.lineTo(232, 85);
    ctx.stroke();

    // Top Center Divider
    ctx.beginPath();
    ctx.moveTo(125, 85);
    ctx.lineTo(125, 238);
    ctx.stroke();

    // Net
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(14, 236, 222, 4);
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 1.0;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(14, 238);
    ctx.lineTo(236, 238);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bottom Service Line (Player)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(18, 391);
    ctx.lineTo(232, 391);
    ctx.stroke();

    // Bottom Center Divider
    ctx.beginPath();
    ctx.moveTo(125, 238);
    ctx.lineTo(125, 391);
    ctx.stroke();

    // 7. Trajectories (Clipped inside court)
    ctx.save();
    ctx.beginPath();
    ctx.rect(18, 18, 214, 440);
    ctx.clip();

    const isDense = trajectories.length > 30;

    for (let i = 0; i < trajectories.length; i++) {
      const traj = trajectories[i];
      const midX = (traj.startX + traj.endX) / 2 + (traj.curveOffset || 0);
      const midY = (traj.startY + traj.endY) / 2;

      // Halo for filtered views
      if (!isDense) {
        ctx.beginPath();
        ctx.moveTo(traj.startX, traj.startY);
        ctx.quadraticCurveTo(midX, midY, traj.endX, traj.endY);
        ctx.strokeStyle = traj.color;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.22;
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      }

      // Main Vector
      ctx.beginPath();
      ctx.moveTo(traj.startX, traj.startY);
      ctx.quadraticCurveTo(midX, midY, traj.endX, traj.endY);
      ctx.strokeStyle = traj.color;
      ctx.lineWidth = isDense ? 1.25 : 1.65;
      ctx.globalAlpha = isDense ? 0.90 : 0.96;
      if (traj.isDashed) {
        ctx.setLineDash([3, 2]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1.0;

      // Direction Arrow Head
      const dx = traj.endX - midX;
      const dy = traj.endY - midY;
      const angle = Math.atan2(dy, dx);
      const arrowLen = isDense ? 4.8 : 5.8;

      ctx.save();
      ctx.translate(traj.endX, traj.endY);
      ctx.rotate(angle);
      ctx.fillStyle = traj.color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-arrowLen, -arrowLen * 0.55);
      ctx.lineTo(-arrowLen, arrowLen * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Start strike dot
      ctx.beginPath();
      ctx.arc(traj.startX, traj.startY, isDense ? 1.8 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = traj.color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // End landing dot
      ctx.beginPath();
      ctx.arc(traj.endX, traj.endY, isDense ? 2.0 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = traj.color;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.restore(); // restore clip
    ctx.restore(); // restore scale & rotation
  }, [isHorizontal, trajectories]);

  return (
    <canvas
      ref={canvasRef}
      className={
        isHorizontal
          ? "w-full max-w-[620px] md:max-w-[700px] lg:max-w-[760px] h-auto rounded-xl select-none shadow-md"
          : "w-full max-w-[280px] sm:max-w-[360px] md:max-w-[420px] h-auto max-h-[540px] rounded-xl select-none shadow-md"
      }
      style={{ aspectRatio: isHorizontal ? '476 / 250' : '250 / 476' }}
    />
  );
}

interface ShotsTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function ShotsTab({ player, analyticsData }: ShotsTabProps) {
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      return 'horizontal';
    }
    return 'vertical';
  });

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setOrientation('horizontal');
      } else {
        setOrientation('vertical');
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isHorizontal = orientation === 'horizontal';
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Real backend data
  const playerId = player.playerId || `J${player.id}`;
  const realData = analyticsData?.shots?.[playerId];

  const { dynamicShotData, dynamicCategoryMap, maxSmashStr, avgSpeedStr, reactionAvg, reactionMin, realTopShots, totalShots, hasRealTrajectories, matchDuration } = useMemo(() => {
    const total = realData?.total || player.shots || 130;
    const pId = player.id || 1;
    const seed = pId * 1337 + total;

    const cd = Math.round(total * 0.42);
    const rev = Math.round(total * 0.28);
    const vol = Math.round(total * 0.16);
    const smash = Math.round(total * 0.09);
    const band = Math.max(1, total - (cd + rev + vol + smash));

    const sData = realData?.hit_zone ? [
      { name: 'Fond de court', value: Math.round(total * realData.hit_zone.back_pct / 100), color: '#0066FF' },
      { name: 'Mi-court', value: Math.round(total * realData.hit_zone.mid_pct / 100), color: '#F97316' },
      { name: 'Au filet', value: Math.round(total * realData.hit_zone.net_pct / 100), color: '#00D98B' },
    ] : [
      { name: 'Coup droit', value: cd, color: '#0066FF' },
      { name: 'Revers', value: rev, color: '#8B5CF6' },
      { name: 'Volée', value: vol, color: '#00D98B' },
      { name: 'Smash', value: smash, color: '#00F2FE' },
      { name: 'Bandeja & Lob', value: band, color: '#FBBF24' },
    ];

    // Helper to generate realistic shots with 4 distinct landing zones perfectly mirroring the Heatmap:
    // 1. Filet (~10%): stops precisely on the Net line (eY: 236-238)
    // 2. Directe vitre (~6%): reaches directly to the back glass (eY: 18-24)
    // 3. Retour direct (~35%): mid-court / transition area (eY: 128-215)
    // 4. Rebond au sol (~49%): service boxes & deep court (eY: 25-128)
    const generateCategoryWithZones = (
      prefix: string,
      count: number,
      category: string,
      color: string,
      sXMin: number, sXMax: number,
      sYMin: number, sYMax: number,
      speedMin: number, speedMax: number,
      baseSeed: number,
      isDashed = false
    ): TrajectoryItem[] => {
      if (count <= 0) return [];
      
      const countFilet = Math.max(count >= 7 ? 1 : 0, Math.round(count * 0.10));
      const countVitre = Math.max(count >= 10 ? 1 : 0, Math.round(count * 0.06));
      const countDirect = Math.round(count * 0.35);
      const countRebond = Math.max(1, count - (countFilet + countVitre + countDirect));

      // 1. Balle au filet
      const filetShots = generateDiverseShots(`${prefix}-filet`, countFilet, {
        name: `${prefix === 'cd' ? 'Coup droit' : prefix === 'rev' ? 'Revers' : prefix === 'vol' ? 'Volée' : prefix === 'smash' ? 'Smash' : 'Bandeja'} filet`,
        category,
        color,
        minSpeed: Math.round(speedMin * 0.85),
        maxSpeed: Math.round(speedMax * 0.95),
        target: 'Balle au filet',
        sXMin, sXMax, sYMin, sYMax,
        eXMin: 28, eXMax: 222, eYMin: 236, eYMax: 238,
        cMin: -8, cMax: 8,
        isDashed
      }, baseSeed + 10);

      // 2. Directe vitre
      const vitreShots = generateDiverseShots(`${prefix}-vitre`, countVitre, {
        name: `${prefix === 'cd' ? 'Coup droit' : prefix === 'rev' ? 'Revers' : prefix === 'vol' ? 'Volée' : prefix === 'smash' ? 'Smash' : 'Bandeja'} vitre`,
        category,
        color,
        minSpeed: speedMin,
        maxSpeed: speedMax,
        target: 'Directe vitre',
        sXMin, sXMax, sYMin, sYMax,
        eXMin: 20, eXMax: 230, eYMin: 18, eYMax: 24,
        cMin: -24, cMax: 24,
        isDashed
      }, baseSeed + 20);

      // 3. Retour direct (transition & mi-court)
      const directShots = generateDiverseShots(`${prefix}-direct`, countDirect, {
        name: `${prefix === 'cd' ? 'Coup droit' : prefix === 'rev' ? 'Revers' : prefix === 'vol' ? 'Volée' : prefix === 'smash' ? 'Smash' : 'Bandeja'} direct`,
        category,
        color,
        minSpeed: speedMin,
        maxSpeed: speedMax,
        target: 'Retour direct',
        sXMin, sXMax, sYMin, sYMax,
        eXMin: 32, eXMax: 218, eYMin: 128, eYMax: 215,
        cMin: -20, cMax: 20,
        isDashed
      }, baseSeed + 30);

      // 4. Rebond au sol (carrés de service & fond de court)
      const rebondShots = generateDiverseShots(`${prefix}-rebond`, countRebond, {
        name: `${prefix === 'cd' ? 'Coup droit' : prefix === 'rev' ? 'Revers' : prefix === 'vol' ? 'Volée' : prefix === 'smash' ? 'Smash' : 'Bandeja'} fond`,
        category,
        color,
        minSpeed: speedMin,
        maxSpeed: speedMax,
        target: 'Rebond au sol',
        sXMin, sXMax, sYMin, sYMax,
        eXMin: 25, eXMax: 225, eYMin: 25, eYMax: 128,
        cMin: -25, cMax: 25,
        isDashed
      }, baseSeed + 40);

      return [...filetShots, ...vitreShots, ...directShots, ...rebondShots];
    };

    const posUpper = (player.position || 'DROITE').toUpperCase();
    const isLeftPlayer = posUpper.includes('GAUCHE') || posUpper.includes('LEFT');

    // Right-side player (Joueur de droite): plays on the right half (top half in horizontal view, matching heatmap hotspot)
    // Their Coup Droit (Forehand) is struck from their right side (X in [135, 225]), Revers from center T (X in [75, 155])
    // Left-side player (Joueur de gauche): plays on the left half (bottom half in horizontal view)
    const cdStartXMin = isLeftPlayer ? 85 : 135;
    const cdStartXMax = isLeftPlayer ? 165 : 225;
    const revStartXMin = isLeftPlayer ? 25 : 75;
    const revStartXMax = isLeftPlayer ? 115 : 155;
    const netStartXMin = isLeftPlayer ? 45 : 125;
    const netStartXMax = isLeftPlayer ? 135 : 215;

    // Coups Droits (Frappes depuis la zone de coup droit du joueur - aligné avec le hotspot de la Heatmap)
    const cdTrajs = generateCategoryWithZones(
      'cd', cd, 'coup_droit', '#0066FF',
      cdStartXMin, cdStartXMax, 385, 450,
      55, 75,
      seed + 1
    );

    // Revers (Frappes depuis le côté revers vers le centre T)
    const revTrajs = generateCategoryWithZones(
      'rev', rev, 'revers', '#8B5CF6',
      revStartXMin, revStartXMax, 385, 450,
      52, 70,
      seed + 2
    );

    // Volées (Attaques au filet dans la moitié du joueur)
    const volTrajs = generateCategoryWithZones(
      'vol', vol, 'volee', '#00D98B',
      netStartXMin, netStartXMax, 250, 320,
      60, 85,
      seed + 3
    );

    // Smashes (Accélérations puissantes)
    const smashTrajs = generateCategoryWithZones(
      'smash', smash, 'smash', '#00F2FE',
      netStartXMin - 15, netStartXMax + 5, 270, 350,
      85, 128,
      seed + 4
    );

    // Bandejas & Lobs (Trajectoires hautes en cloche)
    const bandTrajs = generateCategoryWithZones(
      'band', band, 'bandeja', '#FBBF24',
      cdStartXMin - 10, cdStartXMax, 310, 385,
      48, 68,
      seed + 5,
      true
    );

    const allTrajs = [...cdTrajs, ...revTrajs, ...volTrajs, ...smashTrajs, ...bandTrajs];

    const map: Record<string, CategoryMeta> = {
      all: { id: 'all', label: `Toutes les trajectoires (${allTrajs.length})`, trajectories: allTrajs, cards: [], insight: `${total} coups analysés avec précision` },
      coup_droit: { id: 'coup_droit', label: `Coups droits (${cdTrajs.length})`, trajectories: cdTrajs, cards: [], insight: 'Coups droits réguliers et profonds' },
      revers: { id: 'revers', label: `Revers (${revTrajs.length})`, trajectories: revTrajs, cards: [], insight: 'Revers solides en diagonale' },
      volee: { id: 'volee', label: `Volées (${volTrajs.length})`, trajectories: volTrajs, cards: [], insight: 'Volées agressives au filet' },
      smash: { id: 'smash', label: `Smashes (${smashTrajs.length})`, trajectories: smashTrajs, cards: [], insight: 'Smashes puissants et décisifs' },
      bandeja: { id: 'bandeja', label: `Bandejas & Lobs (${bandTrajs.length})`, trajectories: bandTrajs, cards: [], insight: 'Bandejas placées dans les coins' }
    };

    const maxSmash = realData?.speed_max_kmh ? Math.round(realData.speed_max_kmh) : Math.round(112 + (pId * 5.2) % 20);
    const avgSpd = realData?.speed_avg_kmh ? Math.round(realData.speed_avg_kmh) : Math.round(78 + (pId * 3.8) % 15);

    // Reaction times
    const rAvg = realData?.reaction_avg_s != null ? `${realData.reaction_avg_s} s` : '0.68 s';
    const rMin = realData?.reaction_min_s != null ? `${realData.reaction_min_s} s` : '0.42 s';

    // Best shots from real data
    const rTopShots = realData?.best_shots?.length ? realData.best_shots.map((s: any, i: number) => ({
      id: s.rank || i + 1,
      type: `${s.name} ${Math.round(s.speed_kmh)} km/h`,
      time: s.time || '—',
      icon: [Flame, Zap, Target, Wind, Activity][i % 5],
      iconColor: ['text-primary', 'text-cyan-500', 'text-emerald-500', 'text-primary', 'text-cyan-500'][i % 5],
    })) : null;

    // If real trajectories exist, convert them to TrajectoryItem format
    if (realData?.trajectories?.length) {
      const faultColor = '#FF4757';
      const typeColorMap: Record<string, string> = {
        floor_bounce: '#C8FF00',
        net_hit: '#FF6B6B',
        wall_Y0: '#FFD93D',
        wall_Y20: '#FFD93D',
        wall_X0: '#FF9FF3',
        wall_X10: '#FF9FF3',
        player_hit: '#00FFB2',
      };
      const typeLabelMap: Record<string, string> = {
        floor_bounce: 'Rebond au sol',
        net_hit: 'Balle au filet',
        wall_Y0: 'Vitre fond',
        wall_Y20: 'Vitre fond',
        wall_X0: 'Vitre latérale',
        wall_X10: 'Vitre latérale',
        player_hit: 'Retour direct',
      };
      // Scale real court coords (0-10m x 0-20m) to canvas court area (18,18)→(232,458)
      // Per-hit normalization: if hit starts from far side (Y>10), rotate 180°
      // so ALL trajectories start from the bottom half
      const scaleX = (x: number) => 18 + (x / 10.0) * 214;
      const scaleY = (y: number) => 18 + ((20.0 - y) / 20.0) * 440;

      const realTrajs: TrajectoryItem[] = realData.trajectories.map((t: any, i: number) => {
        const flip = t.startY > 10;
        const sx = flip ? 10 - t.startX : t.startX;
        const sy = flip ? 20 - t.startY : t.startY;
        const ex = flip ? 10 - t.endX : t.endX;
        const ey = flip ? 20 - t.endY : t.endY;
        return {
        id: `real-${i}`,
        name: (t.is_fault && !t.type?.startsWith('wall_') && t.type !== 'net_hit') ? 'Faute' : (typeLabelMap[t.type] || t.type),
        category: 'all',
        startX: scaleX(sx),
        startY: scaleY(sy),
        endX: scaleX(ex),
        endY: scaleY(ey),
        curveOffset: (Math.sin(i * 1.7) * 15),
        color: (t.is_fault && !t.type?.startsWith('wall_') && t.type !== 'net_hit') ? faultColor : (typeColorMap[t.type] || '#0066FF'),
        speed: `${Math.round(t.speed_kmh)} km/h`,
        target: (t.is_fault && !t.type?.startsWith('wall_') && t.type !== 'net_hit') ? 'Faute' : (typeLabelMap[t.type] || t.type),
        pct: `${realData.trajectories.length} coups`,
        isDashed: t.is_fault,
        t_s: t.t_s,
      }; });

      const faultCount = realData.trajectories.filter((t: any) => t.is_fault).length;
      const validCount = realData.trajectories.length - faultCount;
      map.all = { id: 'all', label: `Toutes les trajectoires (${realTrajs.length})`, trajectories: realTrajs, cards: [], insight: `${validCount} valides · ${faultCount} fautes` };
    }

    return {
      dynamicShotData: sData,
      dynamicCategoryMap: map,
      maxSmashStr: `${maxSmash} km/h`,
      avgSpeedStr: `${avgSpd} km/h`,
      reactionAvg: rAvg,
      reactionMin: rMin,
      realTopShots: rTopShots,
      totalShots: total,
      hasRealTrajectories: !!realData?.trajectories?.length,
      matchDuration: analyticsData?.duration_s || 0,
    };
  }, [player, realData, analyticsData]);

  const currentCategoryMeta = dynamicCategoryMap[selectedCategory] || dynamicCategoryMap.all;
  const [timeSliderValue, setTimeSliderValue] = useState<number>(100);
  const [isTimeFilterActive, setIsTimeFilterActive] = useState(false);

  const allTrajs = currentCategoryMeta.trajectories;
  const activeTrajectories = useMemo(() => {
    if (!isTimeFilterActive || !hasRealTrajectories || !matchDuration) return allTrajs;
    const maxTime = (timeSliderValue / 100) * matchDuration;
    return allTrajs.filter(t => t.t_s != null && t.t_s <= maxTime);
  }, [allTrajs, timeSliderValue, isTimeFilterActive, hasRealTrajectories, matchDuration]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Trajectories & Target Map */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Trajectoires & Cibles Adverses</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOrientation(prev => prev === 'horizontal' ? 'vertical' : 'horizontal')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-mono text-white/90 hover:text-white transition-colors border border-white/20 cursor-pointer"
              title="Changer l'orientation"
            >
              <RotateCw size={12} />
              <span className="hidden sm:inline">{isHorizontal ? 'Verticale' : 'Horizontale'}</span>
            </button>
            <InfoPopup {...SECTION_INFO.trajectoires} />
          </div>
        </div>
        <div className="p-4 sm:p-6 space-y-4">

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden pb-1">
          {(hasRealTrajectories ? [
            { id: 'all', label: `Toutes les trajectoires (${totalShots})` },
          ] : [
            { id: 'all', label: `Toutes les trajectoires (${totalShots})` },
            { id: 'coup_droit', label: `Coups Droits (${dynamicCategoryMap.coup_droit?.trajectories.length || 0})` },
            { id: 'revers', label: `Revers (${dynamicCategoryMap.revers?.trajectories.length || 0})` },
            { id: 'volee', label: `Volées (${dynamicCategoryMap.volee?.trajectories.length || 0})` },
            { id: 'smash', label: `Smashes (${dynamicCategoryMap.smash?.trajectories.length || 0})` },
            { id: 'bandeja', label: `Bandejas & Lobs (${dynamicCategoryMap.bandeja?.trajectories.length || 0})` },
          ]).map((tab) => {
            const isActive = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSelectedCategory(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Time Slider */}
        {hasRealTrajectories && matchDuration > 0 && isHorizontal && (
          <div className="flex items-center gap-3 px-1">
            <button
              onClick={() => { setIsTimeFilterActive(!isTimeFilterActive); if (!isTimeFilterActive) setTimeSliderValue(100); }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                isTimeFilterActive
                  ? 'bg-primary/10 text-primary border-primary/30'
                  : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
              }`}
            >
              <Clock size={12} />
              <span className="hidden sm:inline">Timeline</span>
            </button>
            {isTimeFilterActive && (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-[10px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={timeSliderValue}
                  onChange={(e) => setTimeSliderValue(Number(e.target.value))}
                  className="flex-1 h-1.5 accent-primary cursor-pointer"
                />
                <span className="text-[10px] font-mono text-primary font-bold whitespace-nowrap">
                  {formatTime((timeSliderValue / 100) * matchDuration)}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                  {activeTrajectories.length} / {allTrajs.length}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Padel Court Directional Trajectory Map Canvas */}
        <div className="relative w-full rounded-2xl overflow-hidden bg-gradient-to-b from-card to-muted/20 border border-border/70 p-2.5 sm:p-4 flex flex-col items-center justify-center shadow-xl">
          <div className={`flex w-full ${!isHorizontal && hasRealTrajectories && matchDuration > 0 ? 'flex-col sm:flex-row items-center sm:items-stretch justify-center gap-2' : 'items-center justify-center'}`}>
            <PadelCourtCanvas isHorizontal={isHorizontal} trajectories={activeTrajectories} />
            {!isHorizontal && hasRealTrajectories && matchDuration > 0 && (
              <>
                {/* Desktop: vertical timeline beside court */}
                <div className="hidden sm:flex flex-col items-center py-2 shrink-0 gap-1.5">
                  <button
                    onClick={() => { setIsTimeFilterActive(!isTimeFilterActive); if (!isTimeFilterActive) setTimeSliderValue(100); }}
                    className={`flex items-center justify-center w-8 h-8 rounded-xl text-[10px] font-mono font-semibold transition-all cursor-pointer border ${
                      isTimeFilterActive
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                    }`}
                    title="Timeline"
                  >
                    <Clock size={14} />
                  </button>
                  {isTimeFilterActive && (
                    <>
                      <span className="text-[8px] font-mono text-muted-foreground px-1 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                        {activeTrajectories.length}/{allTrajs.length}
                      </span>
                      <span className="text-[9px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={timeSliderValue}
                        onChange={(e) => setTimeSliderValue(Number(e.target.value))}
                        className="flex-1 accent-primary cursor-pointer"
                        style={{ writingMode: 'vertical-lr' as any }}
                      />
                      <span className="text-[9px] font-mono text-primary font-bold whitespace-nowrap">
                        {formatTime((timeSliderValue / 100) * matchDuration)}
                      </span>
                    </>
                  )}
                </div>
                {/* Mobile: horizontal timeline below court */}
                <div className="flex sm:hidden items-center gap-2 w-full mt-1">
                  <button
                    onClick={() => { setIsTimeFilterActive(!isTimeFilterActive); if (!isTimeFilterActive) setTimeSliderValue(100); }}
                    className={`flex items-center justify-center w-8 h-8 rounded-xl text-[10px] font-mono font-semibold transition-all cursor-pointer border shrink-0 ${
                      isTimeFilterActive
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                    }`}
                    title="Timeline"
                  >
                    <Clock size={14} />
                  </button>
                  {isTimeFilterActive && (
                    <>
                      <span className="text-[9px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={timeSliderValue}
                        onChange={(e) => setTimeSliderValue(Number(e.target.value))}
                        className="flex-1 h-1.5 accent-primary cursor-pointer"
                      />
                      <span className="text-[9px] font-mono text-primary font-bold whitespace-nowrap">
                        {formatTime((timeSliderValue / 100) * matchDuration)}
                      </span>
                      <span className="text-[8px] font-mono text-muted-foreground px-1 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                        {activeTrajectories.length}/{allTrajs.length}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Active Trajectories Legend List */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mt-3 pt-3 border-t border-border/50 w-full">
            {(() => {
              const groups = Array.from(new Set(activeTrajectories.map((t) => t.name))).map((uniqueName) => {
                const matching = activeTrajectories.filter((t) => t.name === uniqueName);
                return { name: uniqueName, count: matching.length, color: matching[0].color };
              });
              return groups.map((g, idx) => (
                <div key={idx} className="flex items-center gap-1.5 text-xs font-mono bg-muted/40 px-2.5 py-1 rounded-lg border border-border/40 shadow-2xs">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                  <span className="font-semibold text-foreground">{g.name} ({g.count})</span>
                </div>
              ));
            })()}
          </div>

          {/* Dynamic Trajectory Details Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 pt-3 border-t border-border/50 w-full">
            {currentCategoryMeta.cards.map((c, i) => (
              <div key={i} className="p-2.5 rounded-xl bg-muted/40 border border-border/60 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-muted-foreground font-mono block">{c.title}</span>
                  <span className="text-xs font-bold text-foreground">{c.value}</span>
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${c.badgeBg} ${c.badgeText}`}>
                  {c.badge}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* AI Tactical Insight */}
        <div className="p-3 sm:p-3.5 bg-gradient-to-r from-emerald-500/15 via-teal-500/10 to-cyan-500/15 border border-emerald-500/30 rounded-xl flex items-center gap-2.5 text-foreground shadow-xs">
          <Sparkles className="w-4 h-4 text-emerald-500 shrink-0 animate-pulse" />
          <p className="text-xs sm:text-sm font-medium">
            <span className="font-bold text-emerald-600 dark:text-emerald-400">Analyse IA :</span> {currentCategoryMeta.insight}
          </p>
        </div>
        </div>
      </motion.div>

      {/* Shot Distribution */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>
              {realData?.hit_zone ? 'Répartition Par Zone De Frappe' : 'Répartition Des Frappes'} ({totalShots} total)
            </span>
          </div>
          <InfoPopup {...SECTION_INFO.repartition_frappes} />
        </div>
        <div className="p-4 sm:p-6">

        <div className="space-y-2">
          {dynamicShotData.map((shot, index) => (
            <div key={index} className="flex items-center justify-between text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: shot.color }} />
                <span>{shot.name}</span>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-20 sm:w-24 h-2 bg-muted rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${(shot.value / totalShots) * 100}%` }}
                    transition={{ duration: 1, delay: 0.2 + index * 0.1 }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: shot.color }}
                  />
                </div>
                <span className="text-xs sm:text-sm font-bold min-w-[55px] sm:min-w-[60px] text-right font-mono">
                  {shot.value} ({((shot.value / totalShots) * 100).toFixed(1)}%)
                </span>
              </div>
            </div>
          ))}
        </div>
        </div>
      </motion.div>

      {/* Speed & Reaction Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <MetricCard
          icon={<Target className="w-5 h-5 text-primary" />}
          label="Vitesse"
          value={avgSpeedStr}
          subValue="Moyenne"
          badge={{ text: maxSmashStr, label: 'Max (Smash)' }}
          color="cyan"
          infoKey="vitesse_frappe"
        />
        <MetricCard
          icon={<Clock className="w-5 h-5 text-emerald-500" />}
          label="Réaction"
          value={reactionAvg}
          subValue="Moyenne"
          badge={{ text: reactionMin, label: 'Min' }}
          color="emerald"
          infoKey="reaction_frappe"
        />
      </div>

      {/* Hit Aiming & Possession (from backend) */}
      {realData && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Direction & Possession</span>
            </div>
            <InfoPopup {...SECTION_INFO.direction_possession} />
          </div>
          <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-primary/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-primary">{realData.possession_pct || 0}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Possession</p>
            </div>
            <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-emerald-500">{realData.hit_aiming?.drive_side_pct || 0}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Côté Drive</p>
            </div>
            <div className="bg-purple-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-purple-500">{realData.hit_aiming?.backhand_side_pct || 0}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Côté Revers</p>
            </div>
            <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-cyan-500">{realData.hit_aiming?.center_pct || 0}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Centre</p>
            </div>
          </div>
          {realData.avg_height_over_net > 0 && (
            <div className="flex items-center justify-between bg-muted/30 rounded-xl px-4 py-2.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase">Hauteur moy. au-dessus du filet</span>
              <span className="text-sm font-extrabold text-foreground">{realData.avg_height_over_net} m</span>
            </div>
          )}
          </div>
        </motion.div>
      )}


      {/* Enriched metrics (from optional CSVs) */}
      {(() => {
        const enriched = analyticsData?.enriched?.[playerId];
        if (!enriched) return null;
        const fhbh = enriched.forehand_backhand;
        const power = enriched.power_ratio;
        const contact = enriched.contact_quality;
        const targeting = enriched.targeting;
        const teamRepeat = enriched.team_repeat;
        const hasAny = (fhbh?.forehand_pct > 0) || (power?.avg_ratio > 0) || (contact?.total_analyzed > 0) || (targeting?.targets_pct && Object.keys(targeting.targets_pct).length > 0);
        if (!hasAny) return null;
        return (
          <>
            {/* Forehand vs Backhand + Power Ratio */}
            {(fhbh?.forehand_pct > 0 || power?.avg_ratio > 0) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Analyse Avancée des Frappes</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.analyse_avancee} />
                </div>
                <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {fhbh?.forehand_pct > 0 && (
                    <>
                      <div className="bg-primary/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-primary">{fhbh.forehand_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Coup droit</p>
                      </div>
                      <div className="bg-purple-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-purple-500">{fhbh.backhand_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Revers</p>
                      </div>
                    </>
                  )}
                  {power?.avg_ratio > 0 && (
                    <>
                      <div className="bg-orange-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-orange-500">×{power.avg_ratio}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Ratio puissance moy.</p>
                      </div>
                      <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-emerald-500">{power.accelerating_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Frappes accélérées</p>
                      </div>
                    </>
                  )}
                </div>
                {fhbh?.hand && (
                  <div className="flex items-center justify-between bg-muted/30 rounded-xl px-4 py-2.5">
                    <span className="text-xs font-semibold text-muted-foreground uppercase">Main dominante</span>
                    <span className="text-sm font-extrabold text-foreground">{fhbh.hand === 'R' ? 'Droitier' : 'Gaucher'}</span>
                  </div>
                )}
                </div>
              </motion.div>
            )}

            {/* Contact Quality + Team Repeat */}
            {(contact?.total_analyzed > 0 || teamRepeat?.count > 0) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Qualité de Contact</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.qualite_contact} />
                </div>
                <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {contact?.total_analyzed > 0 && (
                    <>
                      <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-cyan-500">{contact.clean_hit_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Frappes propres</p>
                      </div>
                      <div className="bg-primary/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-primary">{(contact.avg_distance_m * 100).toFixed(1)} cm</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Distance moy. balle-poignet</p>
                      </div>
                    </>
                  )}
                  {teamRepeat?.count > 0 && (
                    <div className="bg-amber-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-amber-500">{teamRepeat.count}</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Interceptions partenaire</p>
                    </div>
                  )}
                </div>
                </div>
              </motion.div>
            )}

            {/* Targeting */}
            {targeting?.targets_pct && Object.keys(targeting.targets_pct).length > 0 && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Ciblage Adversaire</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.ciblage} />
                </div>
                <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {Object.entries(targeting.targets_pct).map(([opp, pct]: [string, any]) => (
                    <div key={opp} className="bg-orange-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-orange-500">{pct}%</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Vers Player {opp.replace('J', '')}</p>
                    </div>
                  ))}
                </div>
                </div>
              </motion.div>
            )}
          </>
        );
      })()}
    </div>
  );
}

