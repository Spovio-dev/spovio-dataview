import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Zap, Flame, Battery, Clock, BarChart2, Timer, TrendingDown } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceDot } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { CircularGauge } from '../CircularGauge';
import { InfoPopup } from '../InfoPopup';
import { SECTION_INFO } from '../sectionInfo';
import type { MatchAnalytics } from '@/types/analytics';
import { IS_PRODUCTION, MISSING, fmt } from '@/lib/displayMode';

interface IntensityTabProps {
  player: AnalyticsPlayer;
  analyticsData?: MatchAnalytics;
}

function peakText(peak: { value: number; time: string } | undefined): string {
  return peak && peak.time ? `${peak.value} m/s² à ${peak.time}` : MISSING;
}

export function IntensityTab({ player, analyticsData }: IntensityTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const realData = analyticsData?.intensity?.[playerId];

  // The player's own intensity score, never another metric in its place
  const intensityScore = realData?.score ?? null;

  const { sprintCount, sprintDistance, sprintMaxSpeed, dynamicAcceleration, sprintBuckets, playerLoad, calories, effectiveMin, totalMin, recoveryHours, peakAccelText, peakDecelText } = useMemo(() => {
    const count = realData?.sprints?.count ?? 0;
    const measured = realData?.sprints?.count != null;
    const sd = realData?.sprint_distribution;
    const pcts = [sd?.short_0_1s ?? 0, sd?.long_1_3s ?? 0, sd?.over_3s ?? 0];
    // Bucket counts from the percentages; the largest bucket absorbs rounding
    const counts = pcts.map((pct) => Math.round((count * pct) / 100));
    const drift = count - counts.reduce((a, b) => a + b, 0);
    const largest = pcts.reduce((best, pct, i) => (pct > pcts[best] ? i : best), 0);
    counts[largest] = Math.max(0, counts[largest] + drift);
    const labels = ['0-1s', '1-3s', '> 3s'];
    const colors = ['bg-cyan-500', 'bg-primary', 'bg-indigo-600'];

    const timeline = realData?.acceleration_timeline ?? [];
    return {
      sprintCount: measured ? count : null,
      sprintDistance: realData?.sprints?.distance_m ?? null,
      // No sprint: no sprint max speed (not the player's max speed)
      sprintMaxSpeed: count > 0 ? realData?.sprints?.max_speed_kmh ?? null : null,
      dynamicAcceleration: timeline,
      sprintBuckets: labels.map((label, i) => ({ label, pct: pcts[i], count: counts[i], color: colors[i] })),
      playerLoad: realData?.player_load ?? null,
      calories: realData?.calories_kcal ?? null,
      effectiveMin: realData?.effective_time_min ?? null,
      totalMin: realData?.total_time_min ?? null,
      recoveryHours: realData?.recovery_hours ?? null,
      peakAccelText: peakText(realData?.peak_accel),
      peakDecelText: peakText(realData?.peak_decel),
    };
  }, [realData]);

  return (
    <div className="space-y-6">
      {/* Intensity Gauge */}
      <CircularGauge value={intensityScore} label="INTENSITÉ DE JEU" distribution={realData?.distribution} />

      {/* Sprints Card */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Sprints</span>
          </div>
          <InfoPopup {...SECTION_INFO.sprints} />
        </div>
        <div className="p-6">

        <div className="grid grid-cols-3 gap-4 mb-4">
          <div className="text-center">
            <div className="text-4xl font-bold mb-1" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
              {fmt(sprintCount)}
            </div>
            <div className="text-xs text-muted-foreground">Nombre</div>
          </div>
          <div className="text-center">
            <div className="text-4xl font-bold mb-1" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
              {fmt(sprintDistance)}
            </div>
            <div className="text-xs text-muted-foreground">Distance (m)</div>
          </div>
          <div className="text-center">
            <div className="text-4xl font-bold mb-1" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
              {fmt(sprintMaxSpeed)}
            </div>
            <div className="text-xs text-muted-foreground">Vitesse Max (km/h)</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-sm font-medium mb-2 text-foreground">
            <BarChart2 className="w-4 h-4 text-primary" />
            <span>Distribution durée sprints :</span>
          </div>
          {sprintBuckets.map((b, i) => (
            <div key={b.label} className="flex items-center justify-between">
              <span className="text-sm">{b.label} ({b.count} sprints)</span>
              <div className="flex items-center gap-2">
                <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${b.pct}%` }}
                    transition={{ duration: 1, delay: 0.3 + i * 0.1 }}
                    className={`h-full ${b.color} rounded-full`}
                  />
                </div>
                <span className="text-sm font-bold min-w-[35px]">{b.pct}%</span>
              </div>
            </div>
          ))}
        </div>
        </div>
      </motion.div>

      {/* Physical Load Card */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Battery className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Charge Physique</span>
          </div>
          <InfoPopup {...SECTION_INFO.charge_physique} />
        </div>
        <div className="p-6">

        <div className="space-y-3">
          {/* Player load: arbitrary scale, hidden in production */}
          {!IS_PRODUCTION && (
            <div className="flex items-center justify-between">
              <span className="text-sm">Charge par minute :</span>
              <span className="text-xl font-bold text-foreground">{fmt(playerLoad)}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sm flex items-center gap-1.5">Calories :</span>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-foreground">{fmt(calories, 'kcal')}</span>
              <Flame className="w-4 h-4 text-primary fill-primary/20" />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm flex items-center gap-1.5">Temps effectif :</span>
            <span className="text-sm font-bold">{fmt(effectiveMin, 'min')} / {fmt(totalMin, 'min')}</span>
          </div>
        </div>

        {/* Recovery: a rule of thumb, not a measure, hidden in production */}
        {!IS_PRODUCTION && (
          <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
            <Clock className="w-4 h-4 text-primary shrink-0" />
            <p className="text-sm">
              <span className="font-semibold">Récupération recommandée : {fmt(recoveryHours as number | null, 'h')}</span>
            </p>
          </div>
        )}
        </div>
      </motion.div>

      {/* Acceleration Chart */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Accélération & Décélération</span>
          </div>
          <InfoPopup {...SECTION_INFO.acceleration} />
        </div>
        <div className="p-6">
        {dynamicAcceleration.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Pas de données d'accélération</p>
        ) : (
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={dynamicAcceleration}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="time" style={{ fontSize: '12px' }} />
            <YAxis domain={['auto', 'auto']} style={{ fontSize: '12px' }} />
            <Tooltip formatter={(value: number, name: string) => [`${value} m/s²`, name]} labelFormatter={(t) => `Tranche ${t}`} />
            <ReferenceLine y={0} stroke="#666" strokeDasharray="3 3" />
            <Line type="monotone" dataKey="acc" stroke="#00D98B" strokeWidth={2} name="Accélération max" />
            <Line type="monotone" dataKey="dec" stroke="#0066FF" strokeWidth={2} name="Décélération max" />
            {realData?.peak_accel?.tick && (
              <ReferenceDot x={realData.peak_accel.tick} y={realData.peak_accel.value} r={5} fill="#00D98B" stroke="#fff"
                label={{ value: `${realData.peak_accel.value}`, position: 'right', fontSize: 11, fill: '#00D98B' }} />
            )}
            {realData?.peak_decel?.tick && (
              <ReferenceDot x={realData.peak_decel.tick} y={realData.peak_decel.value} r={5} fill="#0066FF" stroke="#fff"
                label={{ value: `${realData.peak_decel.value}`, position: 'right', fontSize: 11, fill: '#0066FF' }} />
            )}
          </LineChart>
        </ResponsiveContainer>
        )}
        <div className="mt-4 space-y-2 text-sm">
          <p>Pic accélération : <span className="font-bold text-emerald-500">{peakAccelText}</span></p>
          <p>Pic décélération : <span className="font-bold text-primary">{peakDecelText}</span></p>
        </div>
        </div>
      </motion.div>

      {/* Reaction time: the AI's reaction window caps it, hidden in production */}
      {!IS_PRODUCTION && realData?.reaction_time && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
            <div className="flex items-center gap-2">
              <Timer className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Temps De Réaction</span>
            </div>
            <InfoPopup {...SECTION_INFO.temps_reaction} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-amber-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-amber-500">{fmt(realData.reaction_time.avg_s, 's')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Moyenne</p>
            </div>
            <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-emerald-500">{fmt(realData.reaction_time.min_s, 's')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Meilleur</p>
            </div>
            <div className="bg-rose-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-rose-500">{fmt(realData.reaction_time.max_s, 's')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Plus lent</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2 text-center">
            Basé sur {realData.reaction_time.samples} frappes adverses analysées
          </p>
          </div>
        </motion.div>
      )}

      {realData?.fatigue && realData.fatigue.change_pct != null && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Fatigue (Vitesse Moy. Par Moitié)</span>
            </div>
            <InfoPopup {...SECTION_INFO.fatigue} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="text-center">
              <p className="text-xs text-muted-foreground font-medium mb-1">1ère moitié</p>
              <p className="text-3xl font-black text-foreground">{realData.fatigue.first_half_kmh} <span className="text-sm font-normal">km/h</span></p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground font-medium mb-1">2ème moitié</p>
              <p className="text-3xl font-black text-foreground">{realData.fatigue.second_half_kmh} <span className="text-sm font-normal">km/h</span></p>
            </div>
          </div>
          <div className={`mt-3 p-2 rounded-xl text-center text-sm font-bold ${realData.fatigue.change_pct < -10 ? 'bg-rose-500/10 text-rose-500' : realData.fatigue.change_pct < 0 ? 'bg-amber-500/10 text-amber-500' : 'bg-emerald-500/10 text-emerald-500'}`}>
            {realData.fatigue.change_pct > 0 ? '+' : ''}{realData.fatigue.change_pct}% de variation
          </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

