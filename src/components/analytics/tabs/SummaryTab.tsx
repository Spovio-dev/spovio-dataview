import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Trophy, TrendingUp, Award, Medal, CheckCircle2, Target, ArrowRight, Bot, Calendar } from 'lucide-react';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

interface SummaryTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function SummaryTab({ player, analyticsData }: SummaryTabProps) {
  const { smashMaxSpeed, distStr, srvRegPct, speedQualifier, distQualifier, srvQualifier, srvSubtitle, speedSubtitle, distSubtitle, coachStrengths, coachImprovements, speedBarPct, distBarPct } = useMemo(() => {
    const playerId = player.playerId || `J${player.id}`;
    const realSummary = analyticsData?.summary?.[playerId];

    if (realSummary) {
      const stats = realSummary.best_stats || [];
      const srvStat = stats[0] || { value: '0%', qualifier: '—', subtitle: '' };
      const speedStat = stats[1] || { value: '0 km/h', qualifier: '—', subtitle: '' };
      const distStat = stats[2] || { value: '0 km', qualifier: '—', subtitle: '' };

      const advice = realSummary.coach_advice || {};

      const speedNum = parseFloat(speedStat.value) || 0;
      const distNum = parseFloat(distStat.value) || 0;

      return {
        smashMaxSpeed: speedStat.value,
        distStr: distStat.value,
        srvRegPct: srvStat.value,
        speedQualifier: speedStat.qualifier || '—',
        distQualifier: distStat.qualifier || '—',
        srvQualifier: srvStat.qualifier || '—',
        srvSubtitle: srvStat.subtitle || '',
        speedSubtitle: speedStat.subtitle || '',
        distSubtitle: distStat.subtitle || '',
        coachStrengths: advice.strengths || [],
        coachImprovements: advice.improvements || [],
        speedBarPct: `${Math.min(100, Math.round(speedNum * 100 / 150))}%`,
        distBarPct: `${Math.min(100, Math.round(distNum * 100))}%`,
      };
    }

    return {
      smashMaxSpeed: '— km/h',
      distStr: '— km',
      srvRegPct: '—%',
      speedQualifier: '—',
      distQualifier: '—',
      srvQualifier: '—',
      srvSubtitle: '',
      speedSubtitle: '',
      distSubtitle: '',
      coachStrengths: [],
      coachImprovements: [],
      speedBarPct: '0%',
      distBarPct: '0%',
    };
  }, [player, analyticsData]);
  return (
    <div className="space-y-6">
      {/* Top 3 Performances */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Vos Meilleures Stats</span>
          </div>
          <InfoPopup {...SECTION_INFO.meilleures_stats} />
        </div>
        <div className="p-6">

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
                {srvSubtitle && <p className="text-xs text-muted-foreground mt-1">{srvSubtitle}</p>}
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
                <div className="font-bold mb-1">Vitesse Max Frappe : {smashMaxSpeed}</div>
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
                {speedSubtitle && <p className="text-xs text-muted-foreground mt-1">{speedSubtitle}</p>}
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
                {distSubtitle && <p className="text-xs text-muted-foreground mt-1">{distSubtitle}</p>}
              </div>
            </div>
          </motion.div>
        </div>
        </div>
      </motion.div>

      {/* Progression — requires multiple matches */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Progression Sur Les 10 Derniers Matchs</span>
          </div>
          <InfoPopup {...SECTION_INFO.progression} />
        </div>
        <div className="p-6 text-center text-muted-foreground">
          <TrendingUp className="w-8 h-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">Données historiques non disponibles — un seul match analysé</p>
        </div>
      </motion.div>

      {/* AI Coach Tips */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
        className="bg-gradient-to-br from-primary via-blue-600 to-indigo-900 rounded-2xl shadow-xl text-white border border-primary/30 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Conseils Du Coach IA</span>
          </div>
          <InfoPopup {...SECTION_INFO.coach_ia} />
        </div>
        <div className="p-6">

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
        </div>
      </motion.div>

      {/* Speed P98 (enriched) */}
      {(() => {
        const playerId = player.playerId || `J${player.id}`;
        const enriched = analyticsData?.enriched?.[playerId];
        const sp = enriched?.speed_p98;
        if (!sp || sp.speed_p98_kmh === 0) return null;
        return (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
            className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-rose-500 to-pink-600">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-white" />
                <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Vitesse Avancée (P98)</span>
              </div>
              <InfoPopup {...SECTION_INFO.vitesse_avancee} />
            </div>
            <div className="p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-primary/10 rounded-xl p-3 text-center">
                <p className="text-xl font-extrabold text-primary">{sp.speed_p98_kmh} km/h</p>
                <p className="text-[10px] text-muted-foreground font-semibold uppercase">Vitesse P98</p>
                <p className="text-[9px] text-muted-foreground">Plus fiable que le max</p>
              </div>
              <div className="bg-orange-500/10 rounded-xl p-3 text-center">
                <p className="text-xl font-extrabold text-orange-500">{sp.sprints_gt_5ms}</p>
                <p className="text-[10px] text-muted-foreground font-semibold uppercase">Sprints &gt;18 km/h</p>
              </div>
            </div>
            </div>
          </motion.div>
        );
      })()}
    </div>
  );
}

