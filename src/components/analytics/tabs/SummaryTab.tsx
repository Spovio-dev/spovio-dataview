import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trophy, TrendingUp, Lightbulb, Calendar, Award, Medal, CheckCircle2, Target, ArrowRight, Bot } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';

interface SummaryTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function SummaryTab({ player, analyticsData }: SummaryTabProps) {
  const { evoData, smashMaxSpeed, distStr, srvRegPct, speedQualifier, distQualifier, srvQualifier, coachStrengths, coachImprovements, speedBarPct, distBarPct } = useMemo(() => {
    const playerId = player.playerId || `J${player.id}`;
    const realSummary = analyticsData?.summary?.[playerId];
    const pId = player.id || 1;
    const base = player.performanceScore || 70;

    // Progression chart data (always mock for now — no historical data)
    const data = [
      { match: 'M1', score: Math.max(30, base - 24) },
      { match: 'M2', score: Math.max(35, base - 20) },
      { match: 'M3', score: Math.max(40, base - 16) },
      { match: 'M4', score: Math.max(45, base - 13) },
      { match: 'M5', score: Math.max(50, base - 10) },
      { match: 'M6', score: Math.max(55, base - 8) },
      { match: 'M7', score: Math.max(60, base - 5) },
      { match: 'M8', score: Math.max(62, base - 3) },
      { match: 'M9', score: Math.max(64, base - 1) },
      { match: 'M10', score: base },
    ];

    if (realSummary) {
      const stats = realSummary.best_stats || [];
      const srvStat = stats[0] || { value: '70%', qualifier: 'Bonne base' };
      const speedStat = stats[1] || { value: `${player.maxSpeed} km/h`, qualifier: 'Contrôlé' };
      const distStat = stats[2] || { value: `${player.distance} km`, qualifier: 'Actif' };

      const advice = realSummary.coach_advice || {};

      const speedNum = parseFloat(speedStat.value) || 0;
      const distNum = parseFloat(distStat.value) || 0;

      return {
        evoData: data,
        smashMaxSpeed: speedStat.value,
        distStr: distStat.value,
        srvRegPct: srvStat.value,
        speedQualifier: speedStat.qualifier || 'Contrôlé',
        distQualifier: distStat.qualifier || 'Actif',
        srvQualifier: srvStat.qualifier || 'Bonne base',
        coachStrengths: advice.strengths || ['Bonne régularité en fond de court', 'Recherche intelligente du centre', 'Bon engagement au service'],
        coachImprovements: advice.improvements || ['Oser monter au filet', 'Laisser la balle taper la vitre arrière', 'Préparer la raquette plus tôt'],
        speedBarPct: `${Math.min(100, Math.round(speedNum * 100 / 150))}%`,
        distBarPct: `${Math.min(100, Math.round(distNum * 100))}%`,
      };
    }

    // --- Mock fallback ---
    const fallbackSpeed = player.maxSpeed || 15.2;
    const fallbackDist = player.distance || 2.38;
    return {
      evoData: data,
      smashMaxSpeed: `${fallbackSpeed} km/h`,
      distStr: `${fallbackDist} km`,
      srvRegPct: `${Math.round(65 + ((pId * 5) % 18))}%`,
      speedQualifier: 'Contrôlé',
      distQualifier: 'Actif',
      srvQualifier: 'Bonne base',
      coachStrengths: ['Bonne régularité en fond de court (68% de remises réussies)', 'Recherche intelligente du centre (T) pour sécuriser les échanges', 'Bon engagement au service'],
      coachImprovements: ['Oser monter au filet après avoir lobé les adversaires', 'Laisser la balle taper la vitre arrière pour se donner du temps', 'Préparer la raquette plus tôt sur les balles rapides'],
      speedBarPct: `${Math.min(100, Math.round(fallbackSpeed * 100 / 150))}%`,
      distBarPct: `${Math.min(100, Math.round(fallbackDist * 100))}%`,
    };
  }, [player, analyticsData]);
  return (
    <div className="space-y-6">
      {/* Top 3 Performances */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
      >
        <div className="flex items-center gap-2 mb-6">
          <Trophy className="w-6 h-6 text-primary" />
          <h3 className="font-bold tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
            VOS MEILLEURES STATS
          </h3>
        </div>

        <div className="space-y-4">
          {/* #1 Top Performance */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="relative p-4 bg-primary/10 border-l-4 border-primary rounded-xl border border-border"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 bg-primary/20 rounded-xl text-primary font-black text-xl flex items-center justify-center">
                <Trophy className="w-6 h-6 text-primary" />
              </div>
              <div className="flex-1">
                <div className="font-bold mb-1">Régularité au Service : {srvRegPct} de premières balles</div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: srvRegPct }}
                      transition={{ duration: 1, delay: 0.3 }}
                      className="h-full bg-gradient-to-r from-primary to-cyan-400 rounded-full"
                    />
                  </div>
                  <span className="text-sm font-bold text-primary">{srvQualifier}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Sécurité de mise en jeu</p>
              </div>
            </div>
          </motion.div>

          {/* #2 Performance */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 }}
            className="relative p-4 bg-cyan-500/10 border-l-4 border-cyan-500 rounded-xl border border-border"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 bg-cyan-500/20 rounded-xl text-cyan-500 font-black text-xl flex items-center justify-center">
                <Award className="w-6 h-6 text-cyan-500" />
              </div>
              <div className="flex-1">
                <div className="font-bold mb-1">Vitesse Max : {smashMaxSpeed}</div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: speedBarPct }}
                      transition={{ duration: 1, delay: 0.4 }}
                      className="h-full bg-gradient-to-r from-cyan-500 to-teal-400 rounded-full"
                    />
                  </div>
                  <span className="text-sm font-bold text-cyan-500">{speedQualifier}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Vitesse maximale atteinte</p>
              </div>
            </div>
          </motion.div>

          {/* #3 Performance */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.4 }}
            className="relative p-4 bg-emerald-500/10 border-l-4 border-emerald-500 rounded-xl border border-border"
          >
            <div className="flex items-start gap-3">
              <div className="p-2 bg-emerald-500/20 rounded-xl text-emerald-500 font-black text-xl flex items-center justify-center">
                <Medal className="w-6 h-6 text-emerald-500" />
              </div>
              <div className="flex-1">
                <div className="font-bold mb-1">Volume de Jeu : {distStr} parcourus</div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: distBarPct }}
                      transition={{ duration: 1, delay: 0.5 }}
                      className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 rounded-full"
                    />
                  </div>
                  <span className="text-sm font-bold text-emerald-500">{distQualifier}</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">Excellente mobilité générale</p>
              </div>
            </div>
          </motion.div>
        </div>
      </motion.div>

      {/* Evolution Chart */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
        className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
      >
        <h3 className="font-bold mb-4 tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
          PROGRESSION SUR LES 10 DERNIERS MATCHS
        </h3>
        
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={evoData}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="match" style={{ fontSize: '12px' }} />
            <YAxis domain={[0, 100]} style={{ fontSize: '12px' }} />
            <Tooltip />
            <Line 
              type="monotone" 
              dataKey="score" 
              stroke="#0066FF" 
              strokeWidth={3}
              dot={{ fill: '#0066FF', r: 5 }}
              activeDot={{ r: 7 }}
            />
          </LineChart>
        </ResponsiveContainer>

        <div className="mt-4 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-xl">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-500" />
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
              Tendance : données historiques non disponibles
            </p>
          </div>
        </div>
      </motion.div>

      {/* AI Coach Tips */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
        className="bg-gradient-to-br from-primary via-blue-600 to-indigo-900 rounded-2xl p-6 shadow-xl text-white border border-primary/30"
      >
        <div className="flex items-center gap-2 mb-4">
          <Bot className="w-6 h-6 text-cyan-300" />
          <h3 className="font-bold tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
            CONSEILS DU COACH IA
          </h3>
        </div>

        <div className="space-y-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span className="font-semibold">Points forts :</span>
            </div>
            <ul className="space-y-1 ml-6 text-sm text-white/90">
              {coachStrengths.map((tip: string, i: number) => (
                <li key={i}>• {tip}</li>
              ))}
            </ul>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <Target className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="font-semibold">Axes d'amélioration :</span>
            </div>
            <ul className="space-y-1 ml-6 text-sm text-white/90">
              {coachImprovements.map((tip: string, i: number) => (
                <li key={i}>• {tip}</li>
              ))}
            </ul>
          </div>

          <div className="mt-4 pt-4 border-t border-white/20">
            <div className="flex items-center gap-2 mb-2">
              <Calendar className="w-4 h-4 text-white/90" />
              <span className="font-semibold text-sm">Programme suggéré :</span>
            </div>
            <button className="w-full mt-2 px-4 py-3 bg-white text-primary rounded-xl font-bold hover:bg-gray-100 transition-colors flex items-center justify-between shadow-lg cursor-pointer">
              <span>VOIR LES EXERCICES</span>
              <ArrowRight className="w-4 h-4 text-primary" />
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

