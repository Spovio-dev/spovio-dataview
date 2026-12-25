import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Users, Ruler, BarChart2, Sparkles, User, ArrowLeftRight, ArrowUpDown, Target } from 'lucide-react';
import { EmptyState } from '../EmptyState';
import { InfoPopup } from '../InfoPopup';
import { SECTION_INFO } from '../sectionInfo';
import { RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, ResponsiveContainer, Legend, Tooltip, LineChart, Line, XAxis, YAxis, CartesianGrid, ReferenceArea, ReferenceLine } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import type { MatchAnalytics, RadarData } from '@/types/analytics';
import { IS_PRODUCTION, MISSING, fmt, isMeasured } from '@/lib/displayMode';

/** A share, "—" when not measured */
const pctText = (v: number | null | undefined) => fmt(v, '%');
const barWidth = (v: number | null | undefined) => `${isMeasured(v) ? Math.min(100, Math.max(0, v)) : 0}%`;
const metres = (v: number | null | undefined) => (isMeasured(v) ? `${v.toFixed(1)}m` : MISSING);

interface TeamTabProps {
  player: AnalyticsPlayer;
  analyticsData?: MatchAnalytics;
}

const RADAR_LABELS: Record<keyof RadarData, string> = {
  service_control: 'Contrôle du service',
  attack_power: 'Puissance en attaque',
  aggressiveness: 'Agressivité des coups',
  targeting: 'Espaces non couverts',
  court_coverage: 'Couverture du terrain',
  service_speed: 'Vitesse de service',
};

const RADAR_KEYS = Object.keys(RADAR_LABELS) as (keyof RadarData)[];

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
    const avg: Partial<Record<keyof RadarData, number>> = {};
    for (const key of RADAR_KEYS) {
      let sum = 0;
      let count = 0;
      for (const p of allPlayers) {
        const value = radarAll[p]?.[key];
        if (value != null) {
          sum += value;
          count++;
        }
      }
      avg[key] = count > 0 ? Math.round(sum / count) : undefined;
    }

    return RADAR_KEYS.map(key => ({
      metric: RADAR_LABELS[key],
      player: playerRadar[key] ?? null,
      partner: partnerRadar?.[key] ?? null,
      average: avg[key] ?? null,
    }));
  }, [player, analyticsData]);

  const { effortYou, effortPartner, effortFrappes, effortDistance, effortSprints, coordination, distanceTimeline, avgDistance, optimalBand } = useMemo(() => {
    const teamKey = player.team || 'A';
    const realTeam = analyticsData?.team?.[teamKey];

    if (realTeam) {
      const playerId = player.playerId || `J${player.id}`;
      const teamPlayers = teamKey === 'A' ? ['J1', 'J2'] : ['J3', 'J4'];
      const partnerId = teamPlayers.find(p => p !== playerId) || teamPlayers[1];

      const effortSplit = realTeam.effort_split ?? {};
      const effortDetails = realTeam.effort_details;

      return {
        effortYou: effortSplit[playerId] ?? null,
        effortPartner: effortSplit[partnerId] ?? null,
        effortFrappes: { you: effortDetails?.frappes?.[playerId] ?? null, partner: effortDetails?.frappes?.[partnerId] ?? null },
        effortDistance: { you: effortDetails?.distance?.[playerId] ?? null, partner: effortDetails?.distance?.[partnerId] ?? null },
        effortSprints: { you: effortDetails?.sprints?.[playerId] ?? null, partner: effortDetails?.sprints?.[partnerId] ?? null },
        coordination: realTeam.coordination || null,
        distanceTimeline: realTeam.distance_timeline || null,
        avgDistance: realTeam.avg_distance_m ?? null,
        optimalBand: realTeam.optimal_band_m ?? ([5, 7] as [number, number]),
      };
    }

    return {
      effortYou: null as number | null,
      effortPartner: null as number | null,
      effortFrappes: { you: null as number | null, partner: null as number | null },
      effortDistance: { you: null as number | null, partner: null as number | null },
      effortSprints: { you: null as number | null, partner: null as number | null },
      coordination: null,
      distanceTimeline: null,
      avgDistance: null,
      optimalBand: [5, 7] as [number, number],
    };
  }, [player, analyticsData]);

  return (
    <div className="space-y-6">
      {/* Radar Chart — 6 Key Metrics: arbitrary 0-100 scales, hidden in production */}
      {!IS_PRODUCTION && (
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
      )}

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
                <span className="text-xs text-white/80 ml-2">— Moy. {metres(avgDistance)}</span>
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
                y1={optimalBand[0]}
                y2={optimalBand[1]}
                fill="#10B981"
                fillOpacity={0.1}
                stroke="#10B981"
                strokeOpacity={0.3}
                strokeDasharray="4 4"
                label={{ value: `Zone optimale ${optimalBand[0]}-${optimalBand[1]}m`, position: 'insideTopLeft', fontSize: 9, fill: '#10B981' }}
              />
              {isMeasured(avgDistance) && (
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
                animate={{ width: barWidth(effortYou) }}
                transition={{ duration: 1, delay: 0.4 }}
                className="h-full bg-gradient-to-r from-primary to-cyan-500 flex items-center justify-end pr-3"
              >
                <span className="text-white text-sm font-bold">{pctText(effortYou)}</span>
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
                animate={{ width: barWidth(effortPartner) }}
                transition={{ duration: 1, delay: 0.5 }}
                className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 flex items-center justify-end pr-3"
              >
                <span className="text-white text-sm font-bold">{pctText(effortPartner)}</span>
              </motion.div>
            </div>
          </div>
        </div>

        <div className="border-t border-border pt-4">
          <p className="text-sm font-medium mb-3">Détails :</p>
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Frappes :</span>
              <span>Vous <span className="font-bold text-primary">{pctText(effortFrappes.you)}</span> | Partenaire <span className="font-bold text-emerald-500">{pctText(effortFrappes.partner)}</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Distance :</span>
              <span>Vous <span className="font-bold text-primary">{pctText(effortDistance.you)}</span> | Partenaire <span className="font-bold text-emerald-500">{pctText(effortDistance.partner)}</span></span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Sprints :</span>
              <span>Vous <span className="font-bold text-primary">{pctText(effortSprints.you)}</span> | Partenaire <span className="font-bold text-emerald-500">{pctText(effortSprints.partner)}</span></span>
            </div>
          </div>
        </div>

        {/* Advice: a fixed rule of thumb, hidden in production */}
        {!IS_PRODUCTION && isMeasured(effortYou) && isMeasured(effortPartner) && Math.abs(effortYou - effortPartner) > 15 && (
          <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <p className="text-sm font-medium">Déséquilibre notable : pensez à alterner les montées au filet.</p>
          </div>
        )}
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
                {metres(coordination.avg_dist_m)}
              </div>
            </div>
            <div className="p-3 bg-cyan-500/10 border border-cyan-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <ArrowLeftRight className="w-4 h-4 text-cyan-500" />
                <span className="text-xs text-muted-foreground">Écart latéral</span>
              </div>
              <div className="text-2xl font-bold text-cyan-600 dark:text-cyan-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {metres(coordination.x_spread_m)}
              </div>
            </div>
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <ArrowUpDown className="w-4 h-4 text-amber-500" />
                <span className="text-xs text-muted-foreground">Écart profondeur</span>
              </div>
              <div className="text-2xl font-bold text-amber-600 dark:text-amber-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {metres(coordination.y_spread_m)}
              </div>
            </div>
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-center">
              <div className="flex items-center justify-center gap-1 mb-1">
                <Users className="w-4 h-4 text-emerald-500" />
                <span className="text-xs text-muted-foreground">Formation mixte</span>
              </div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
                {isMeasured(coordination.both_net_pct) && isMeasured(coordination.both_back_pct)
                  ? `${(100 - coordination.both_net_pct - coordination.both_back_pct).toFixed(0)}%`
                  : MISSING}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-muted-foreground">Les deux au filet</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">{isMeasured(coordination.both_net_pct) ? `${coordination.both_net_pct.toFixed(1)}%` : MISSING}</span>
              </div>
              <div className="h-3 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: barWidth(coordination.both_net_pct) }}
                  transition={{ duration: 1 }}
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-muted-foreground">Les deux au fond</span>
                <span className="font-bold text-primary">{isMeasured(coordination.both_back_pct) ? `${coordination.both_back_pct.toFixed(1)}%` : MISSING}</span>
              </div>
              <div className="h-3 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: barWidth(coordination.both_back_pct) }}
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
