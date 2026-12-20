import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { TrendingUp, Activity, Compass, Target, Sparkles, ArrowLeftRight, ArrowUpDown } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { Heatmap } from '../Heatmap';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

interface PositionTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function PositionTab({ player, analyticsData }: PositionTabProps) {
  const { matchId } = useParams<{ matchId?: string }>();
  const playerId = player.playerId || `J${player.id}`;
  const realPos = analyticsData?.position?.[playerId];

  const { timelineData, surfaceCoverage, netDistance, highlightText, avgSpeed } = useMemo(() => {
    // ── Real data from backend ──
    if (realPos) {
      return {
        timelineData: realPos.timeline || [],
        surfaceCoverage: `${realPos.surface_pct}%`,
        netDistance: `${realPos.dist_to_net_m} m`,
        highlightText: realPos.highlight || '',
        avgSpeed: realPos.speed_avg_kmh,
      };
    }

    // ── Fallback: mock data ──
    const posUpper = (player?.position || 'FOND DE COURT').toUpperCase();
    const isNet = posUpper.includes('FILET') || posUpper.includes('NET');
    const isMid = posUpper.includes('MI-COURT') || posUpper.includes('MID');

    const baseZone = isNet ? 2.2 : isMid ? 1.5 : 0.8;
    const pId = player?.id || 1;

    const timeline = [
      { time: "0'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 3) % 7 - 3) * 0.15)).toFixed(1)) },
      { time: "15'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 5) % 7 - 2) * 0.2)).toFixed(1)) },
      { time: "30'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 2) % 7 - 4) * 0.18)).toFixed(1)) },
      { time: "45'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 4) % 7 - 1) * 0.22)).toFixed(1)) },
      { time: "60'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 6) % 7 - 3) * 0.19)).toFixed(1)) },
      { time: "75'", zone: Number(Math.max(0.2, Math.min(2.8, baseZone + ((pId * 1) % 7 - 2) * 0.25)).toFixed(1)) },
    ];

    const surface = (70 + (pId * 3.7) % 15).toFixed(1);
    const distNet = isNet ? "3.8 m" : isMid ? "5.4 m" : "7.6 m";

    let highlight = "Vous avez maintenu une position de fond de court solide tout au long du match";
    if (isNet) {
      highlight = "Forte présence offensive au filet avec plus de 65% de transitions rapides";
    } else if (isMid) {
      highlight = "Excellente couverture en zone de transition et bandejas régulières";
    }

    return {
      timelineData: timeline,
      surfaceCoverage: `${surface}%`,
      netDistance: distNet,
      highlightText: highlight,
      avgSpeed: undefined as number | undefined,
    };
  }, [player, matchId, realPos]);

  return (
    <div className="space-y-6">
      {/* Heatmap Card Component */}
      <Heatmap player={player} analyticsData={analyticsData} />

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<Activity className="w-5 h-5 text-primary" />}
          label="Distance"
          value={`${player.distance} km`}
          subValue="Totale"
          badge={{ text: avgSpeed ? `Moy. ${avgSpeed} km/h` : '+12% vs avg', trend: 'up' }}
          color="cyan"
          infoKey="distance"
        />
        <MetricCard
          icon={<TrendingUp className="w-5 h-5 text-primary" />}
          label="Vitesse"
          value={`${player.maxSpeed} km/h`}
          subValue="Max"
          badge={{ text: avgSpeed ? `${avgSpeed} km/h` : '4.2 km/h', label: 'Moyenne' }}
          color="cyan"
          infoKey="vitesse"
        />
        <MetricCard
          icon={<Compass className="w-5 h-5 text-emerald-500" />}
          label="Surface"
          value={surfaceCoverage}
          subValue="Couverte"
          badge={{ text: realPos ? (realPos.surface_pct >= 50 ? 'Élevée' : realPos.surface_pct >= 30 ? 'Moyenne' : 'Faible') : 'Top 20%', trend: realPos ? (realPos.surface_pct >= 50 ? 'trophy' : 'check') : 'trophy' }}
          color="emerald"
          infoKey="surface"
        />
        <MetricCard
          icon={<Target className="w-5 h-5 text-emerald-500" />}
          label="Distance"
          value={netDistance}
          subValue="au Filet"
          badge={{ text: realPos ? (realPos.dist_to_net_m < 4 ? 'Filet' : realPos.dist_to_net_m < 7 ? 'Mi-court' : 'Fond') : 'Optimal', trend: 'check' }}
          color="emerald"
          infoKey="distance_filet"
        />
      </div>

      {/* Coverage Section */}
      {realPos?.coverage && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-violet-500 to-purple-600">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Couverture du Terrain</span>
            </div>
            <InfoPopup {...SECTION_INFO.couverture} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-2">
                <ArrowLeftRight className="w-4 h-4 text-cyan-500" />
                <span className="text-sm text-muted-foreground font-medium">Horizontale</span>
              </div>
              <div className="text-3xl font-black text-foreground">{realPos.coverage.horizontal_pct}%</div>
              <div className="mt-2 w-full bg-muted rounded-full h-2">
                <div
                  className="bg-cyan-500 h-2 rounded-full transition-all"
                  style={{ width: `${Math.min(100, realPos.coverage.horizontal_pct)}%` }}
                />
              </div>
            </div>
            <div className="text-center">
              <div className="flex items-center justify-center gap-2 mb-2">
                <ArrowUpDown className="w-4 h-4 text-emerald-500" />
                <span className="text-sm text-muted-foreground font-medium">Verticale</span>
              </div>
              <div className="text-3xl font-black text-foreground">{realPos.coverage.vertical_pct}%</div>
              <div className="mt-2 w-full bg-muted rounded-full h-2">
                <div
                  className="bg-emerald-500 h-2 rounded-full transition-all"
                  style={{ width: `${Math.min(100, realPos.coverage.vertical_pct)}%` }}
                />
              </div>
            </div>
          </div>
          </div>
        </motion.div>
      )}

      {/* Zones Distribution */}
      {realPos?.zones && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.37 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Répartition par Zone</span>
            </div>
            <InfoPopup {...SECTION_INFO.repartition_zone} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: "Attaque", pct: realPos.zones.attack_pct, bg: "bg-red-500" },
              { label: "Défense", pct: realPos.zones.defense_pct, bg: "bg-blue-500" },
              { label: "Transition", pct: realPos.zones.transition_pct, bg: "bg-amber-500" },
            ].map((z) => (
              <div key={z.label} className="text-center">
                <div className="text-2xl font-black text-foreground">{z.pct}%</div>
                <div className="text-xs text-muted-foreground font-medium mt-1">{z.label}</div>
                <div className="mt-2 w-full bg-muted rounded-full h-2">
                  <div className={`${z.bg} h-2 rounded-full transition-all`} style={{ width: `${Math.min(100, z.pct)}%` }} />
                </div>
              </div>
            ))}
          </div>
          </div>
        </motion.div>
      )}

      {/* Position Evolution Chart */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Évolution Position (Timeline)</span>
          </div>
          <InfoPopup {...SECTION_INFO.evolution_position} />
        </div>
        <div className="p-6">
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={timelineData}>
            <defs>
              <linearGradient id="positionGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00D98B" stopOpacity={0.8}/>
                <stop offset="50%" stopColor="#06b6d4" stopOpacity={0.5}/>
                <stop offset="100%" stopColor="#0066FF" stopOpacity={0.3}/>
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="time" style={{ fontSize: '12px' }} />
            <YAxis domain={[0, 3]} ticks={[0, 1, 2, 3]} tickFormatter={(value) => ['Fond', 'Mi-ct', 'Filet'][value] || ''} style={{ fontSize: '12px' }} />
            <Tooltip />
            <Area type="monotone" dataKey="zone" stroke="#0066FF" strokeWidth={2} fill="url(#positionGradient)" />
          </AreaChart>
        </ResponsiveContainer>
        <div className="mt-4 p-3 bg-primary/10 border border-primary/20 rounded-xl flex items-center gap-2 text-foreground">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <p className="text-sm">
            <span className="font-medium">{highlightText}</span>
          </p>
        </div>
        </div>
      </motion.div>
    </div>
  );
}

