import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Users, Ruler, BarChart2, Sparkles, User, CheckCircle2, ArrowLeftRight, ArrowUpDown, Target } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';

interface TeamTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function TeamTab({ player, analyticsData }: TeamTabProps) {
  const { syncScore, avgDistance, defPct, offPct, dData, zoneOptimal, zoneFar, zoneClose, effortYou, effortPartner, effortFrappes, effortDistance, effortSprints, adviceText, coordination } = useMemo(() => {
    const teamKey = player.team || 'A';
    const realTeam = analyticsData?.team?.[teamKey];

    if (realTeam) {
      const playerId = player.playerId || `J${player.id}`;
      // Find the partner key
      const teamPlayers = teamKey === 'A' ? ['J1', 'J2'] : ['J3', 'J4'];
      const partnerId = teamPlayers.find(p => p !== playerId) || teamPlayers[1];

      const effortSplit = realTeam.effort_split || {};
      const effortDetails = realTeam.effort_details || {};
      const zones = realTeam.zone_distribution || {};

      return {
        syncScore: realTeam.sync_score ?? 70,
        avgDistance: `${realTeam.avg_distance_m ?? 6.0} m`,
        defPct: realTeam.formation_def_pct ?? 50,
        offPct: realTeam.formation_off_pct ?? 50,
        dData: (realTeam.distance_timeline || []).map((p: any) => ({ time: p.time, distance: p.distance })),
        zoneOptimal: zones.optimal_5_7m ?? 78,
        zoneFar: zones.too_far_7m ?? 15,
        zoneClose: zones.too_close_5m ?? 7,
        effortYou: effortSplit[playerId] ?? 50,
        effortPartner: effortSplit[partnerId] ?? 50,
        effortFrappes: { you: effortDetails.frappes?.[playerId] ?? 50, partner: effortDetails.frappes?.[partnerId] ?? 50 },
        effortDistance: { you: effortDetails.distance?.[playerId] ?? 50, partner: effortDetails.distance?.[partnerId] ?? 50 },
        effortSprints: { you: effortDetails.sprints?.[playerId] ?? 50, partner: effortDetails.sprints?.[partnerId] ?? 50 },
        adviceText: realTeam.advice || 'Bonne coordination ! Continuez à maintenir votre formation.',
        coordination: realTeam.coordination || null,
      };
    }

    // --- Mock fallback ---
    const pId = player.id || 1;
    const baseScore = player.performanceScore || 70;
    const sScore = Math.min(96, Math.max(52, Math.round(baseScore * 0.95 + ((pId * 3) % 7))));
    const aDist = (5.8 + ((pId * 4) % 9) * 0.15).toFixed(1);
    const def = Math.round(55 + ((pId * 7) % 20));
    const off = 100 - def;

    const distTimeline = [
      { time: "0'", distance: Number((6.0 + (pId * 0.3) % 1.2).toFixed(1)) },
      { time: "15'", distance: Number((5.5 + (pId * 0.4) % 1.4).toFixed(1)) },
      { time: "30'", distance: Number((7.2 + (pId * 0.5) % 1.8).toFixed(1)) },
      { time: "45'", distance: Number((5.2 + (pId * 0.3) % 1.3).toFixed(1)) },
      { time: "60'", distance: Number((6.4 + (pId * 0.4) % 1.5).toFixed(1)) },
      { time: "75'", distance: Number((5.0 + (pId * 0.3) % 1.1).toFixed(1)) },
    ];

    return {
      syncScore: sScore,
      avgDistance: `${aDist} m`,
      defPct: def,
      offPct: off,
      dData: distTimeline,
      zoneOptimal: 78,
      zoneFar: 15,
      zoneClose: 7,
      effortYou: 58,
      effortPartner: 42,
      effortFrappes: { you: 58, partner: 42 },
      effortDistance: { you: 62, partner: 38 },
      effortSprints: { you: 55, partner: 45 },
      adviceText: 'Montez ensemble au filet après un bon lob pour couvrir l\'espace central.',
      coordination: null,
    };
  }, [player, analyticsData]);

  return (
    <div className="space-y-6">
      {/* Coordination Score */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
      >
        <h3 className="font-bold mb-6 text-center tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
          COORDINATION AVEC PARTENAIRE
        </h3>

        <div className="flex justify-center mb-6">
          <div className="relative w-40 h-40">
            <svg className="transform -rotate-90 w-40 h-40">
              <circle
                cx="80"
                cy="80"
                r="60"
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                className="text-muted/30"
              />
              <motion.circle
                cx="80"
                cy="80"
                r="60"
                fill="none"
                stroke="#00D98B"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 60}
                initial={{ strokeDashoffset: 2 * Math.PI * 60 }}
                animate={{ strokeDashoffset: 2 * Math.PI * 60 - (syncScore / 100) * 2 * Math.PI * 60 }}
                transition={{ duration: 2, ease: 'easeOut' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <motion.div
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5, duration: 0.5 }}
                className="text-5xl font-bold text-[#00D98B]"
                style={{ fontFamily: 'Bebas Neue, sans-serif' }}
              >
                {syncScore}
              </motion.div>
              <div className="text-sm text-muted-foreground">Score Sync / 100</div>
            </div>
          </div>
        </div>

        <div className="space-y-3 text-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Ruler className="w-4 h-4 text-primary" />
              <span>Distance moyenne :</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold">{avgDistance}</span>
              <span className="text-xs px-2 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-full font-medium border border-amber-500/20 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> En progression
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-primary" />
              <span>Temps formation défensive (fond) :</span>
            </div>
            <span className="font-bold">{defPct}%</span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <BarChart2 className="w-4 h-4 text-cyan-500" />
              <span>Temps formation offensive (filet) :</span>
            </div>
            <span className="font-bold">{offPct}%</span>
          </div>
        </div>

        <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <p className="text-sm font-medium">Conseil Partenaire : {adviceText}</p>
        </div>
      </motion.div>

      {/* Distance Between Partners */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
      >
        <h3 className="font-bold mb-4 tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
          DISTANCE ENTRE PARTENAIRES (Temps réel)
        </h3>
        
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={dData}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="time" style={{ fontSize: '12px' }} />
            <YAxis domain={[0, 10]} style={{ fontSize: '12px' }} label={{ value: 'm', position: 'insideLeft' }} />
            <Tooltip />
            <ReferenceLine y={5} stroke="#00D98B" strokeDasharray="3 3" strokeWidth={2} label="Min Optimal" />
            <ReferenceLine y={7} stroke="#00D98B" strokeDasharray="3 3" strokeWidth={2} label="Max Optimal" />
            <Line type="monotone" dataKey="distance" stroke="#0066FF" strokeWidth={3} dot={{ fill: '#0066FF', r: 4 }} />
          </LineChart>
        </ResponsiveContainer>

        <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
          <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-center">
            <div className="font-bold text-emerald-600 dark:text-emerald-400">{zoneOptimal}%</div>
            <div className="text-muted-foreground">Zone optimale (5-7m)</div>
          </div>
          <div className="p-2 bg-primary/10 border border-primary/20 rounded-xl text-center">
            <div className="font-bold text-primary">{zoneFar}%</div>
            <div className="text-muted-foreground">Trop éloignés (&gt;7m)</div>
          </div>
          <div className="p-2 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-center">
            <div className="font-bold text-cyan-600 dark:text-cyan-400">{zoneClose}%</div>
            <div className="text-muted-foreground">Trop proches (&lt;5m)</div>
          </div>
        </div>
      </motion.div>

      {/* Activity Ratio */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
      >
        <div className="flex items-center gap-2 mb-4">
          <Users className="w-5 h-5 text-primary" />
          <h3 className="font-bold tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
            QUI FAIT LE PLUS D'EFFORTS ?
          </h3>
        </div>

        <div className="space-y-3 mb-4">
          <div className="flex items-center gap-3">
            <span className="text-sm min-w-[100px] flex items-center gap-1 font-medium">
              <User className="w-3.5 h-3.5 text-primary" /> Vous
            </span>
            <div className="flex-1 h-8 bg-muted rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${effortYou}%` }}
                transition={{ duration: 1, delay: 0.4 }}
                className="h-full bg-gradient-to-r from-primary to-cyan-500 flex items-center justify-end pr-3"
              >
                <span className="text-white text-sm font-bold">{effortYou}%</span>
              </motion.div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm min-w-[100px] flex items-center gap-1 font-medium">
              <User className="w-3.5 h-3.5 text-emerald-500" /> Partenaire
            </span>
            <div className="flex-1 h-8 bg-muted rounded-full overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${effortPartner}%` }}
                transition={{ duration: 1, delay: 0.5 }}
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 flex items-center justify-end pr-3"
              >
                <span className="text-white text-sm font-bold">{effortPartner}%</span>
              </motion.div>
            </div>
          </div>
        </div>

        <div className="border-t border-border pt-4">
          <p className="text-sm font-medium mb-3">Détails :</p>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">• Frappes :</span>
              <span>Vous <span className="font-bold text-primary">{effortFrappes.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortFrappes.partner}%</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">• Distance :</span>
              <span>Vous <span className="font-bold text-primary">{effortDistance.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortDistance.partner}%</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">• Sprints :</span>
              <span>Vous <span className="font-bold text-primary">{effortSprints.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortSprints.partner}%</span></span>
            </div>
          </div>
        </div>

        <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <p className="text-sm font-medium">{Math.abs(effortYou - effortPartner) > 15 ? 'Déséquilibre notable : pensez à alterner les montées au filet.' : 'Équilibre bon, mais pensez à alterner les montées au filet.'}</p>
        </div>
      </motion.div>

      {/* Cross-CSV: Team Coordination */}
      {coordination && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="bg-card text-card-foreground border border-border rounded-2xl p-6 shadow-lg"
        >
          <div className="flex items-center gap-2 mb-4">
            <Target className="w-5 h-5 text-cyan-500" />
            <h3 className="font-bold tracking-wide" style={{ fontFamily: 'Montserrat, sans-serif' }}>
              COORDINATION SPATIALE (Fusion CSV)
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3 mb-4">
            <div className="p-3 bg-primary/10 border border-primary/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Ruler className="w-4 h-4 text-primary" />
                <span className="text-xs text-muted-foreground">Distance moy.</span>
              </div>
              <div className="text-2xl font-bold text-primary" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {coordination.avg_dist_m?.toFixed(1) ?? '—'}m
              </div>
            </div>
            <div className="p-3 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <ArrowLeftRight className="w-4 h-4 text-cyan-500" />
                <span className="text-xs text-muted-foreground">Écart latéral</span>
              </div>
              <div className="text-2xl font-bold text-cyan-600 dark:text-cyan-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {coordination.x_spread_m?.toFixed(1) ?? '—'}m
              </div>
            </div>
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <ArrowUpDown className="w-4 h-4 text-amber-500" />
                <span className="text-xs text-muted-foreground">Écart profondeur</span>
              </div>
              <div className="text-2xl font-bold text-amber-600 dark:text-amber-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {coordination.y_spread_m?.toFixed(1) ?? '—'}m
              </div>
            </div>
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Users className="w-4 h-4 text-emerald-500" />
                <span className="text-xs text-muted-foreground">Formation mixte</span>
              </div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {(100 - (coordination.both_net_pct ?? 0) - (coordination.both_back_pct ?? 0)).toFixed(0)}%
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-muted-foreground">Les deux au filet</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{coordination.both_net_pct?.toFixed(1) ?? 0}%</span>
              </div>
              <div className="h-3 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${coordination.both_net_pct ?? 0}%` }}
                  transition={{ duration: 1 }}
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-muted-foreground">Les deux au fond</span>
                <span className="font-bold text-primary">{coordination.both_back_pct?.toFixed(1) ?? 0}%</span>
              </div>
              <div className="h-3 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${coordination.both_back_pct ?? 0}%` }}
                  transition={{ duration: 1 }}
                  className="h-full bg-gradient-to-r from-primary to-cyan-500 rounded-full"
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

