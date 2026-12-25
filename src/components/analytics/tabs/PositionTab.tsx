import { useMemo, useRef, useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, Activity, Compass, Target, ArrowLeftRight, ArrowUpDown, Navigation, Zap, MapPin, UserCheck } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { Heatmap } from '../Heatmap';
import { InfoPopup } from '../InfoPopup';
import { SECTION_INFO } from '../sectionInfo';
import type { MatchAnalytics, TimelinePoint } from '@/types/analytics';
import { IS_PRODUCTION, fmt, isMeasured } from '@/lib/displayMode';

interface PositionTabProps {
  player: AnalyticsPlayer;
  players?: AnalyticsPlayer[];
  onSelectPlayer?: (player: AnalyticsPlayer) => void;
  analyticsData?: MatchAnalytics;
}

/** Timeline zone scale: 3 = net (0 m), 1.5 = mid-court (5 m), 0 = back wall (10 m) */
const ZONE_LABELS: Record<number, string> = { 0: 'Fond', 1.5: 'Mi-court', 3: 'Filet' };
// Same zone as the player card role (backend: distance to the net, 3 m / 6 m)
const ROLE_BADGE: Record<string, string> = { 'FILET': 'Filet', 'MI-COURT': 'Mi-court', 'FOND DE COURT': 'Fond' };
const zoneLabel = (value: number) => ZONE_LABELS[value] ?? '';

export function PositionTab({ player, players, onSelectPlayer, analyticsData }: PositionTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const realPos = analyticsData?.position?.[playerId];

  const { timelineData, surfaceCoverage, netDistance, avgSpeed } = useMemo(() => {
    // ── Real data from backend ──
    if (realPos) {
      return {
        timelineData: realPos.timeline ?? [],
        surfaceCoverage: fmt(realPos.surface_pct, '%'),
        netDistance: fmt(realPos.dist_to_net_m, 'm'),
        avgSpeed: realPos.speed_avg_kmh,
      };
    }

    return {
      timelineData: [],
      surfaceCoverage: fmt(null),
      netDistance: fmt(null),
      avgSpeed: undefined as number | undefined,
    };
  }, [realPos]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const allPlayers = players && players.length > 0 ? players : [player];

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handler = () => {
      const idx = Math.round(el.scrollLeft / (el.scrollWidth / allPlayers.length));
      setActiveIdx(Math.min(idx, allPlayers.length - 1));
    };
    el.addEventListener('scroll', handler, { passive: true });
    return () => el.removeEventListener('scroll', handler);
  }, [allPlayers.length]);

  return (
    <div className="space-y-6">
      {/* All Players Stats Cards */}
      <div>
        <div ref={scrollRef} className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden gap-2.5 pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:pb-0 sm:overflow-visible">
          {allPlayers.map((p, index) => {
            const isUser = p.id === 1 || p.isUser || index === 0;
            const isSelected = player.id === p.id;
            const isTeamA = p.team === 'A';

            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                onClick={() => onSelectPlayer?.(p)}
                className={`w-[68vw] max-w-[220px] shrink-0 snap-center sm:w-auto sm:max-w-none relative overflow-hidden rounded-xl text-left transition-all border cursor-pointer ${
                  isSelected
                    ? 'bg-card border-2 border-primary shadow-md shadow-primary/10 z-10'
                    : 'bg-card/70 backdrop-blur-md border-border/80 hover:border-primary/50'
                }`}
              >
                <div className={`flex items-center justify-between px-2.5 sm:px-3 py-1.5 bg-gradient-to-r ${
                  isUser ? 'from-primary to-indigo-600' : isTeamA ? 'from-cyan-500 to-blue-600' : 'from-emerald-500 to-teal-600'
                }`}>
                  <div className="flex items-center gap-1.5 truncate pr-1">
                    {isUser && <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />}
                    <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-white truncate" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                      {p.name}
                    </span>
                  </div>
                  {isUser ? (
                    <div className="bg-white/20 text-white border border-white/30 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-extrabold shrink-0">VOUS</div>
                  ) : (
                    <div className="bg-white/20 text-white border border-white/30 px-1.5 sm:px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-semibold shrink-0">
                      {isTeamA ? 'Équipe A' : 'Équipe B'}
                    </div>
                  )}
                </div>
                <div className="p-2.5 sm:p-3">
                  <div className="flex items-center gap-1 mb-1.5 text-[10px] sm:text-xs text-muted-foreground">
                    <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                    <span className="truncate">{p.position}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-0.5 sm:gap-1 mb-1.5 sm:mb-2 text-center bg-muted/30 p-1 sm:p-1.5 rounded-lg border border-border/40">
                    <div>
                      <Navigation className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-cyan-500 mx-auto mb-0.5" />
                      <div className="text-xs sm:text-base font-extrabold leading-none text-foreground">{fmt(p.distance)}</div>
                      <div className="text-[9px] sm:text-[10px] text-muted-foreground mt-0.5">km</div>
                    </div>
                    <div>
                      <Zap className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-primary mx-auto mb-0.5" />
                      <div className="text-xs sm:text-base font-extrabold leading-none text-foreground">{fmt(p.maxSpeed)}</div>
                      <div className="text-[9px] sm:text-[10px] text-muted-foreground mt-0.5">km/h</div>
                    </div>
                    <div>
                      <Target className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-500 mx-auto mb-0.5" />
                      <div className="text-xs sm:text-base font-extrabold leading-none text-foreground">{fmt(p.shots)}</div>
                      <div className="text-[9px] sm:text-[10px] text-muted-foreground mt-0.5">frappes</div>
                    </div>
                  </div>
                  {/* Performance: a mix of other values with arbitrary weights, hidden in production */}
                  {!IS_PRODUCTION && isMeasured(p.performanceScore) && (
                  <div className="bg-muted/40 rounded-lg p-1 sm:p-1.5">
                    <div className="flex items-center justify-between mb-0.5 text-[9px] sm:text-[10px]">
                      <span className="text-muted-foreground font-medium">Performance</span>
                      <span className="font-bold text-foreground">{p.performanceScore}%</span>
                    </div>
                    <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${p.performanceScore}%` }}
                        transition={{ duration: 0.8, delay: 0.2 + index * 0.1 }}
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500"
                      />
                    </div>
                  </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
        {allPlayers.length > 1 && (
          <div className="flex sm:hidden items-center justify-center gap-1.5 mt-2">
            {allPlayers.map((_, i) => (
              <div key={i} className={`rounded-full transition-all ${i === activeIdx ? 'w-4 h-1.5 bg-primary' : 'w-1.5 h-1.5 bg-muted-foreground/30'}`} />
            ))}
          </div>
        )}
      </div>

      {/* Heatmap Card Component */}
      <Heatmap player={player} analyticsData={analyticsData} />

      {/* Metrics Grid */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<Activity className="w-5 h-5 text-primary" />}
          label="Distance"
          value={fmt(player.distance, 'km')}
          subValue="Totale"
          badge={{ text: `Moy. ${fmt(avgSpeed, 'km/h')}` }}
          color="cyan"
          infoKey="distance"
        />
        <MetricCard
          icon={<TrendingUp className="w-5 h-5 text-primary" />}
          label="Vitesse"
          value={fmt(player.maxSpeed, 'km/h')}
          subValue="Max"
          badge={{ text: fmt(avgSpeed, 'km/h'), label: 'Moyenne' }}
          color="cyan"
          infoKey="vitesse"
        />
        <MetricCard
          icon={<Compass className="w-5 h-5 text-emerald-500" />}
          label="Surface"
          value={surfaceCoverage}
          subValue="Couverte"
          badge={isMeasured(realPos?.surface_pct)
            ? { text: realPos.surface_pct >= 50 ? 'Élevée' : realPos.surface_pct >= 30 ? 'Moyenne' : 'Faible' }
            : undefined}
          color="emerald"
          infoKey="surface"
        />
        <MetricCard
          icon={<Target className="w-5 h-5 text-emerald-500" />}
          label="Distance"
          value={netDistance}
          subValue="au Filet"
          badge={realPos && (ROLE_BADGE[realPos.role] || isMeasured(realPos.dist_to_net_m))
            ? { text: ROLE_BADGE[realPos.role] ?? (realPos.dist_to_net_m! < 3 ? 'Filet' : realPos.dist_to_net_m! < 6 ? 'Mi-court' : 'Fond') }
            : undefined}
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
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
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
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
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
            <YAxis domain={[0, 3]} ticks={[0, 1.5, 3]} tickFormatter={zoneLabel} width={70} style={{ fontSize: '12px' }} />
            <Tooltip
              formatter={(_value, _name, item) => {
                const dist = (item.payload as TimelinePoint).dist_net_m;
                return [dist == null ? 'Pas de suivi' : `${dist.toLocaleString('fr-FR')} m du filet`, 'Position'];
              }}
            />
            <Area type="monotone" dataKey="zone" stroke="#0066FF" strokeWidth={2} fill="url(#positionGradient)" />
          </AreaChart>
        </ResponsiveContainer>
        </div>
      </motion.div>
    </div>
  );
}

