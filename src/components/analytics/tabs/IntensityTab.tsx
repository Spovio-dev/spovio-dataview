import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { Zap, Flame, Battery, Clock, BarChart2, Timer, TrendingDown } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { CircularGauge } from '../CircularGauge';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

interface IntensityTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function IntensityTab({ player, analyticsData }: IntensityTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const realData = analyticsData?.intensity?.[playerId];

  const intensityScore = realData?.score ?? player.performanceScore;

  const { sprintCount, sprintDistance, sprintMaxSpeed, dynamicAcceleration, shortSprints, longSprints, shortPct, longPct, playerLoad, calories, effectiveMin, totalMin, recoveryHours, peakAccelText, peakDecelText } = useMemo(() => {
    if (realData) {
      const sp = realData.sprints || {};
      const sd = realData.sprint_distribution || {};
      const count = sp.count || 0;
      const sPct = sd.short_0_2s || 78;
      const lPct = sd.long_2_4s || (100 - sPct);
      const shortS = Math.round(count * sPct / 100);
      const longS = Math.max(0, count - shortS);

      const accTimeline = (realData.acceleration_timeline || []).map((pt: any) => ({
        time: pt.time,
        acc: pt.acc ?? 0,
        dec: pt.dec ?? 0,
      }));

      const pa = realData.peak_accel || {};
      const pd = realData.peak_decel || {};

      return {
        sprintCount: count,
        sprintDistance: sp.distance_m || 0,
        sprintMaxSpeed: sp.max_speed_kmh || player.maxSpeed,
        dynamicAcceleration: accTimeline.length > 0 ? accTimeline : [{ time: "0'", acc: 0, dec: 0 }],
        shortSprints: shortS,
        longSprints: longS,
        shortPct: sPct,
        longPct: lPct,
        playerLoad: realData.player_load ?? ((player.distance || 2.4) * 98.5),
        calories: realData.calories_kcal ?? Math.round((player.distance || 2.4) * 215),
        effectiveMin: realData.effective_time_min ?? Math.round((player.distance || 2.4) * 18),
        totalMin: realData.total_time_min ?? 85,
        recoveryHours: realData.recovery_hours ?? '36-48',
        peakAccelText: `${pa.value ?? 3.8} m/s² à ${pa.time ?? "34'12\""}`,
        peakDecelText: `${pd.value ?? -3.2} m/s² à ${pd.time ?? "58'34\""}`,
      };
    }

    // --- Mock fallback ---
    const pId = player.id || 1;
    const distKm = player.distance || 2.4;
    const sprints = Math.round(distKm * 7.5 + (pId % 3));
    const sDistance = Math.round(sprints * 9.2);

    const shortS = Math.round(sprints * 0.78);
    const longS = Math.max(1, sprints - shortS);
    const sPct = Math.round((shortS / sprints) * 100);
    const lPct = 100 - sPct;

    const accData = [
      { time: "0'", acc: 0, dec: 0 },
      { time: "15'", acc: Number((2.4 + (pId * 0.4) % 1.5).toFixed(1)), dec: Number((-1.2 - (pId * 0.3) % 1.2).toFixed(1)) },
      { time: "30'", acc: Number((3.2 + (pId * 0.5) % 1.8).toFixed(1)), dec: Number((-2.0 - (pId * 0.4) % 1.5).toFixed(1)) },
      { time: "45'", acc: Number((2.2 + (pId * 0.3) % 1.4).toFixed(1)), dec: Number((-2.8 - (pId * 0.5) % 1.6).toFixed(1)) },
      { time: "60'", acc: Number((2.9 + (pId * 0.4) % 1.6).toFixed(1)), dec: Number((-1.6 - (pId * 0.3) % 1.3).toFixed(1)) },
      { time: "75'", acc: Number((1.8 + (pId * 0.3) % 1.2).toFixed(1)), dec: Number((-2.1 - (pId * 0.4) % 1.4).toFixed(1)) },
    ];

    return {
      sprintCount: sprints,
      sprintDistance: sDistance,
      sprintMaxSpeed: player.maxSpeed,
      dynamicAcceleration: accData,
      shortSprints: shortS,
      longSprints: longS,
      shortPct: sPct,
      longPct: lPct,
      playerLoad: Number((distKm * 98.5).toFixed(1)),
      calories: Math.round(distKm * 215),
      effectiveMin: Math.round(distKm * 18),
      totalMin: 85,
      recoveryHours: '36-48',
      peakAccelText: "3.8 m/s² à 34'12\"",
      peakDecelText: "-3.2 m/s² à 58'34\"",
    };
  }, [player, realData]);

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
              {sprintCount}
            </div>
            <div className="text-xs text-muted-foreground">Nombre</div>
          </div>
          <div className="text-center">
            <div className="text-4xl font-bold mb-1" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
              {sprintDistance}
            </div>
            <div className="text-xs text-muted-foreground">Distance (m)</div>
          </div>
          <div className="text-center">
            <div className="text-4xl font-bold mb-1" style={{ fontFamily: 'Bebas Neue, sans-serif' }}>
              {sprintMaxSpeed}
            </div>
            <div className="text-xs text-muted-foreground">Vitesse Max (km/h)</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-sm font-medium mb-2 text-foreground">
            <BarChart2 className="w-4 h-4 text-primary" />
            <span>Distribution durée sprints :</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">0-2s ({shortSprints} sprints)</span>
            <div className="flex items-center gap-2">
              <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${shortPct}%` }}
                  transition={{ duration: 1, delay: 0.3 }}
                  className="h-full bg-cyan-500 rounded-full"
                />
              </div>
              <span className="text-sm font-bold min-w-[35px]">{shortPct}%</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">2-4s ({longSprints} sprints)</span>
            <div className="flex items-center gap-2">
              <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${longPct}%` }}
                  transition={{ duration: 1, delay: 0.4 }}
                  className="h-full bg-primary rounded-full"
                />
              </div>
              <span className="text-sm font-bold min-w-[35px]">{longPct}%</span>
            </div>
          </div>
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
          <div className="flex items-center justify-between">
            <span className="text-sm">Player Load :</span>
            <span className="text-xl font-bold text-foreground">{playerLoad}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">Calories :</span>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-foreground">{calories} kcal</span>
              <Flame className="w-4 h-4 text-primary fill-primary/20" />
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm">Temps effectif :</span>
            <span className="text-sm font-bold">{effectiveMin} min / {totalMin} min</span>
          </div>
        </div>

        <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
          <Clock className="w-4 h-4 text-primary shrink-0" />
          <p className="text-sm">
            <span className="font-semibold">Récupération recommandée : {recoveryHours}h</span>
          </p>
        </div>
        </div>
      </motion.div>

      {/* Acceleration Chart */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Accélération & Décélération</span>
          </div>
          <InfoPopup {...SECTION_INFO.acceleration} />
        </div>
        <div className="p-6">
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={dynamicAcceleration}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="time" style={{ fontSize: '12px' }} />
            <YAxis domain={[-4, 4]} style={{ fontSize: '12px' }} />
            <Tooltip />
            <ReferenceLine y={0} stroke="#666" strokeDasharray="3 3" />
            <Line type="monotone" dataKey="acc" stroke="#00D98B" strokeWidth={2} name="Accélération" />
            <Line type="monotone" dataKey="dec" stroke="#0066FF" strokeWidth={2} name="Décélération" />
          </LineChart>
        </ResponsiveContainer>
        <div className="mt-4 space-y-2 text-sm">
          <p>Pic accélération : <span className="font-bold text-emerald-500">{peakAccelText}</span></p>
          <p>Pic décélération : <span className="font-bold text-primary">{peakDecelText}</span></p>
        </div>
        </div>
      </motion.div>

      {/* Reaction Time & Fatigue (cross-CSV) */}
      {realData?.reaction_time && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-amber-500 to-yellow-600">
            <div className="flex items-center gap-2">
              <Timer className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Temps De Réaction</span>
            </div>
            <InfoPopup {...SECTION_INFO.temps_reaction} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-amber-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-amber-500">{realData.reaction_time.avg_s}s</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Moyenne</p>
            </div>
            <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-emerald-500">{realData.reaction_time.min_s}s</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Meilleur</p>
            </div>
            <div className="bg-rose-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-rose-500">{realData.reaction_time.max_s}s</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Plus lent</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2 text-center">
            Basé sur {realData.reaction_time.samples} frappes adverses analysées
          </p>
          </div>
        </motion.div>
      )}

      {realData?.fatigue && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.55 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-rose-500 to-pink-600">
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

