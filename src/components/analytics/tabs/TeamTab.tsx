import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Users, Ruler, BarChart2, Sparkles, User, ArrowLeftRight, ArrowUpDown, Target, Trophy, Swords, Shield } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Legend, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid, ReferenceArea, ReferenceLine } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';

interface TeamTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

const RADAR_LABELS: Record<string, string> = {
  service_control: 'Contrôle du service',
  attack_power: 'Puissance en attaque',
  aggressiveness: 'Agressivité des coups',
  targeting: 'Espaces non couverts',
  court_coverage: 'Couverture du terrain',
  service_speed: 'Vitesse de service',
};

const RADAR_KEYS = Object.keys(RADAR_LABELS);

export function TeamTab({ player, analyticsData }: TeamTabProps) {
  const radarData = useMemo(() => {
    const radarAll = analyticsData?.radar;
    if (!radarAll) return null;

    const playerId = player.playerId || `J${player.id}`;
    const teamKey = player.team || 'A';
    const teamPlayers = teamKey === 'A' ? ['J1', 'J2'] : ['J3', 'J4'];
    const partnerId = teamPlayers.find(p => p !== playerId) || teamPlayers[1];

    const playerRadar = radarAll[playerId];
    const partnerRadar = radarAll[partnerId];
    if (!playerRadar) return null;

    const allPlayers = ['J1', 'J2', 'J3', 'J4'];
    const avg: Record<string, number> = {};
    for (const key of RADAR_KEYS) {
      let sum = 0;
      let count = 0;
      for (const p of allPlayers) {
        if (radarAll[p]?.[key] != null) {
          sum += radarAll[p][key];
          count++;
        }
      }
      avg[key] = count > 0 ? Math.round(sum / count) : 0;
    }

    return RADAR_KEYS.map(key => ({
      metric: RADAR_LABELS[key],
      player: playerRadar[key] ?? 0,
      partner: partnerRadar?.[key] ?? 0,
      average: avg[key],
    }));
  }, [player, analyticsData]);

  const { effortYou, effortPartner, effortFrappes, effortDistance, effortSprints, adviceText, coordination, distanceTimeline, avgDistance } = useMemo(() => {
    const teamKey = player.team || 'A';
    const realTeam = analyticsData?.team?.[teamKey];

    if (realTeam) {
      const playerId = player.playerId || `J${player.id}`;
      const teamPlayers = teamKey === 'A' ? ['J1', 'J2'] : ['J3', 'J4'];
      const partnerId = teamPlayers.find(p => p !== playerId) || teamPlayers[1];

      const effortSplit = realTeam.effort_split || {};
      const effortDetails = realTeam.effort_details || {};

      return {
        effortYou: effortSplit[playerId] ?? 50,
        effortPartner: effortSplit[partnerId] ?? 50,
        effortFrappes: { you: effortDetails.frappes?.[playerId] ?? 50, partner: effortDetails.frappes?.[partnerId] ?? 50 },
        effortDistance: { you: effortDetails.distance?.[playerId] ?? 50, partner: effortDetails.distance?.[partnerId] ?? 50 },
        effortSprints: { you: effortDetails.sprints?.[playerId] ?? 50, partner: effortDetails.sprints?.[partnerId] ?? 50 },
        adviceText: realTeam.advice || 'Bonne coordination ! Continuez à maintenir votre formation.',
        coordination: realTeam.coordination || null,
        distanceTimeline: realTeam.distance_timeline || null,
        avgDistance: realTeam.avg_distance_m ?? null,
      };
    }

    return {
      effortYou: 0,
      effortPartner: 0,
      effortFrappes: { you: 0, partner: 0 },
      effortDistance: { you: 0, partner: 0 },
      effortSprints: { you: 0, partner: 0 },
      adviceText: 'Données non disponibles.',
      coordination: null,
      distanceTimeline: null,
      avgDistance: null,
    };
  }, [player, analyticsData]);

  return (
    <div className="space-y-6">
      {/* Radar Chart — 6 Key Metrics */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.5 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <BarChart2 className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>6 Métriques Clés</span>
          </div>
          <InfoPopup {...SECTION_INFO.metriques_cles} />
        </div>
        <div className="p-6">

        {radarData ? (
          <>
            <ResponsiveContainer width="100%" height={320}>
              <RadarChart data={radarData} outerRadius="75%">
                <PolarGrid stroke="#374151" strokeOpacity={0.3} />
                <PolarAngleAxis
                  dataKey="metric"
                  tick={{ fontSize: 10, fill: '#9CA3AF' }}
                  tickLine={false}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={{ fontSize: 9, fill: '#6B7280' }}
                  tickCount={5}
                  axisLine={false}
                />
                <Radar
                  name="Vous"
                  dataKey="player"
                  stroke="#06B6D4"
                  fill="#06B6D4"
                  fillOpacity={0.2}
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#06B6D4' }}
                />
                <Radar
                  name="Coéquipier"
                  dataKey="partner"
                  stroke="#1E3A5F"
                  fill="#1E3A5F"
                  fillOpacity={0.1}
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#1E3A5F' }}
                />
                <Radar
                  name="Moyenne"
                  dataKey="average"
                  stroke="#9CA3AF"
                  fill="none"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  dot={false}
                />
                <Legend
                  iconType="line"
                  wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'hsl(var(--card))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(value: number) => `${value}`}
                />
              </RadarChart>
            </ResponsiveContainer>

            {/* Metric details as compact badges */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
              {radarData.map(d => (
                <div key={d.metric} className="flex items-center gap-2.5 p-2 bg-muted/30 rounded-lg">
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] text-muted-foreground leading-tight truncate">{d.metric}</div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-sm font-bold text-cyan-500">{d.player}</span>
                    <span className="text-[10px] text-muted-foreground/60">/</span>
                    <span className="text-sm font-medium text-slate-500 dark:text-slate-400">{d.partner}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <EmptyState message="Données radar non disponibles" />
        )}
        </div>
      </motion.div>

      {/* Grand Slam Style Match Stats */}
      {(() => {
        const ms = analyticsData?.match_stats;
        const teamKey = player.team || 'A';
        const oppKey = teamKey === 'A' ? 'B' : 'A';
        const us = ms?.[teamKey];
        const them = ms?.[oppKey];
        if (!us || !them) return null;

        const StatRow = ({ label, left, right, leftSub, rightSub, highlight }: {
          label: string; left: string | number; right: string | number;
          leftSub?: string; rightSub?: string; highlight?: boolean;
        }) => (
          <div className={`flex items-center justify-between py-2.5 px-3 ${highlight ? 'bg-primary/5' : ''} border-b border-border/40 last:border-b-0`}>
            <div className="text-right min-w-[70px]">
              <span className="text-sm font-bold text-foreground">{left}</span>
              {leftSub && <span className="text-[10px] text-muted-foreground block font-mono">{leftSub}</span>}
            </div>
            <div className="flex-1 text-center">
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">{label}</span>
            </div>
            <div className="text-left min-w-[70px]">
              <span className="text-sm font-bold text-foreground">{right}</span>
              {rightSub && <span className="text-[10px] text-muted-foreground block font-mono">{rightSub}</span>}
            </div>
          </div>
        );

        const SectionHeader = ({ icon: Icon, label, color }: { icon: any; label: string; color: string }) => (
          <div className={`flex items-center justify-center gap-2 py-2 bg-gradient-to-r ${color} rounded-t-xl`}>
            <Icon className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>{label}</span>
          </div>
        );

        return (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
          >
            {/* Header with team names */}
            <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-primary/10 via-transparent to-cyan-500/10 border-b border-border">
              <div className="text-center">
                <span className="text-xs font-bold uppercase tracking-wide text-primary" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                  Équipe {teamKey}
                </span>
                <span className="text-[10px] text-muted-foreground block">Vous</span>
              </div>
              <div className="text-center flex items-center gap-1.5">
                <div>
                  <Trophy className="w-5 h-5 text-amber-500 mx-auto mb-0.5" />
                  <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                    Stats du Match
                  </span>
                </div>
                <InfoPopup {...SECTION_INFO.stats_match} variant="inline" />
              </div>
              <div className="text-center">
                <span className="text-xs font-bold uppercase tracking-wide text-cyan-500" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                  Équipe {oppKey}
                </span>
                <span className="text-[10px] text-muted-foreground block">Adversaires</span>
              </div>
            </div>

            {/* MATCH section */}
            <SectionHeader icon={Swords} label="Match" color="from-primary to-blue-600" />
            <div>
              <StatRow label="Total Points Won" left={`${us.points_won_pct}%`} right={`${them.points_won_pct}%`} leftSub={`${us.points_won}/${us.points_total}`} rightSub={`${them.points_won}/${them.points_total}`} highlight />
              <StatRow label="Serve Points Won" left={`${us.serve_won_pct}%`} right={`${them.serve_won_pct}%`} leftSub={`${us.serve_won}/${us.serve_total}`} rightSub={`${them.serve_won}/${them.serve_total}`} />
              <StatRow label="Return Points Won" left={`${us.return_won_pct}%`} right={`${them.return_won_pct}%`} leftSub={`${us.return_won}/${us.return_total}`} rightSub={`${them.return_won}/${them.return_total}`} />
              <StatRow label="Longest Streak" left={us.longest_streak} right={them.longest_streak} />
            </div>

            {/* SERVICE section */}
            <SectionHeader icon={Target} label="Service" color="from-emerald-500 to-teal-600" />
            <div>
              <StatRow label="Aces" left={us.aces} right={them.aces} />
              <StatRow label="Double Faults" left={us.double_faults} right={them.double_faults} />
              <StatRow label="1st Serve Pts Won" left={`${us.first_serve_won_pct}%`} right={`${them.first_serve_won_pct}%`} leftSub={`${us.first_serve_won}/${us.first_serve_total}`} rightSub={`${them.first_serve_won}/${them.first_serve_total}`} highlight />
              <StatRow label="2nd Serve Pts Won" left={`${us.second_serve_won_pct}%`} right={`${them.second_serve_won_pct}%`} leftSub={`${us.second_serve_won}/${us.second_serve_total}`} rightSub={`${them.second_serve_won}/${them.second_serve_total}`} />
              <StatRow label="Service Games" left={us.service_games} right={them.service_games} />
            </div>

            {/* RETURN section */}
            <SectionHeader icon={Shield} label="Return" color="from-amber-500 to-orange-600" />
            <div>
              <StatRow label="1st Return Pts Won" left={`${us.first_return_won_pct}%`} right={`${them.first_return_won_pct}%`} leftSub={`${us.first_return_won}/${us.first_return_total}`} rightSub={`${them.first_return_won}/${them.first_return_total}`} highlight />
              <StatRow label="2nd Return Pts Won" left={`${us.second_return_won_pct}%`} right={`${them.second_return_won_pct}%`} leftSub={`${us.second_return_won}/${us.second_return_total}`} rightSub={`${them.second_return_won}/${them.second_return_total}`} />
              <StatRow label="Return Games" left={us.return_games} right={them.return_games} />
            </div>
          </motion.div>
        );
      })()}

      {/* Distance Between Partners */}
      {distanceTimeline && distanceTimeline.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
            <div className="flex items-center gap-2">
              <Ruler className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Distance Entre Partenaires</span>
              {avgDistance != null && (
                <span className="text-xs text-white/80 ml-2">— Moy. {avgDistance.toFixed(1)}m</span>
              )}
            </div>
            <InfoPopup {...SECTION_INFO.distance_partenaires} />
          </div>
          <div className="p-6">

          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={distanceTimeline}>
              <CartesianGrid strokeDasharray="3 3" stroke="#374151" strokeOpacity={0.2} />
              <XAxis
                dataKey="time"
                tick={{ fontSize: 10, fill: '#9CA3AF' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#9CA3AF' }}
                tickLine={false}
                axisLine={false}
                unit="m"
                domain={[0, 'auto']}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
                formatter={(value: number) => [`${value.toFixed(1)}m`, 'Distance']}
              />
              <ReferenceArea
                y1={3}
                y2={6}
                fill="#10B981"
                fillOpacity={0.1}
                stroke="#10B981"
                strokeOpacity={0.3}
                strokeDasharray="4 4"
                label={{ value: 'Zone optimale 3-6m', position: 'insideTopLeft', fontSize: 9, fill: '#10B981' }}
              />
              {avgDistance != null && (
                <ReferenceLine
                  y={avgDistance}
                  stroke="#F59E0B"
                  strokeDasharray="6 3"
                  strokeWidth={1.5}
                  label={{ value: `Moy. ${avgDistance.toFixed(1)}m`, position: 'right', fontSize: 10, fill: '#F59E0B' }}
                />
              )}
              <Line
                type="monotone"
                dataKey="distance"
                stroke="#06B6D4"
                strokeWidth={2}
                dot={{ r: 2, fill: '#06B6D4' }}
                activeDot={{ r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
          </div>
        </motion.div>
      )}

      {/* Activity Ratio */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Qui Fait Le Plus D'Efforts ?</span>
          </div>
          <InfoPopup {...SECTION_INFO.efforts} />
        </div>
        <div className="p-6">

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
              <span className="text-muted-foreground">Frappes :</span>
              <span>Vous <span className="font-bold text-primary">{effortFrappes.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortFrappes.partner}%</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Distance :</span>
              <span>Vous <span className="font-bold text-primary">{effortDistance.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortDistance.partner}%</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Sprints :</span>
              <span>Vous <span className="font-bold text-primary">{effortSprints.you}%</span> | Partenaire <span className="font-bold text-emerald-500">{effortSprints.partner}%</span></span>
            </div>
          </div>
        </div>

        <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <p className="text-sm font-medium">{Math.abs(effortYou - effortPartner) > 15 ? 'Déséquilibre notable : pensez à alterner les montées au filet.' : adviceText}</p>
        </div>
        </div>
      </motion.div>

      {/* Cross-CSV: Team Coordination */}
      {coordination && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Coordination Spatiale</span>
            </div>
            <InfoPopup {...SECTION_INFO.coordination} />
          </div>
          <div className="p-6">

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
          </div>
        </motion.div>
      )}
    </div>
  );
}
