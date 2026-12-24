import { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Crosshair, BarChart3, Activity, RotateCw, Map } from 'lucide-react';
import { InfoPopup } from './InfoPopup';
import { SECTION_INFO } from './sectionInfo';
import type { AnalyticsPlayer } from './PlayerSelector';
import type { MatchAnalytics } from '@/types/analytics';

interface HeatmapProps {
  player?: AnalyticsPlayer;
  analyticsData?: MatchAnalytics;
}

// ─── Court SVG geometry ──────────────────────────────────────────────────────
const VBW = 250;
const VBH = 476;
const M = 18;
const CW = VBW - M * 2;   // 214 — court width
const CH = VBH - M * 2;   // 440 — court height

const NET_Y = M + CH / 2;     // 238 — net center
const SVC_T = M + CH * 0.152; // ~85 — top service line
const SVC_B = M + CH * 0.848; // ~391 — bottom service line
const MID_X = VBW / 2;        // 125 — centerline X

type Blob = { x: number; y: number; r: number; i: number };

function heatColor(i: number): string {
  if (i >= 0.82) return "#EF4444"; // Vivid Red - Peak Hotspot
  if (i >= 0.62) return "#F97316"; // Bright Orange - High Intensity
  if (i >= 0.42) return "#FBBF24"; // Warm Amber/Gold
  if (i >= 0.25) return "#10B981"; // Emerald
  if (i >= 0.12) return "#06B6D4"; // Cyan
  return "#38BDF8"; // Sky Blue
}

function heatAlpha(i: number): number {
  return Math.min(0.98, 0.38 + i * 0.62);
}

type BallLanding = {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
};



interface CourtSVGProps {
  orientation: 'vertical' | 'horizontal';
  blobs: Blob[];
  ballLandings: BallLanding[];
}

// ─── Court SVG ───────────────────────────────────────────────────────────────
function CourtSVG({ orientation, blobs, ballLandings }: CourtSVGProps) {
  const isHorizontal = orientation === 'horizontal';

  return (
    <svg
      viewBox={isHorizontal ? "0 0 476 250" : "0 0 250 476"}
      preserveAspectRatio="xMidYMid meet"
      className={
        isHorizontal
          ? "w-full max-w-[560px] md:max-w-[620px] lg:max-w-[680px] h-auto drop-shadow-xl select-none"
          : "w-full max-w-[300px] xs:max-w-[340px] sm:max-w-[400px] h-auto max-h-[520px] drop-shadow-xl select-none"
      }
      aria-label="Padel court position heatmap and opponent ball landing impacts"
    >
      <defs>
        <filter id="hblur" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="10" />
        </filter>

        <linearGradient id="padelturf" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0284C7" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>

        <pattern id="cgrid" x={M} y={M} width="21.4" height="22" patternUnits="userSpaceOnUse">
          <path d="M 21.4 0 L 0 0 0 22" fill="none" stroke="#FFFFFF" strokeWidth="0.3" strokeOpacity="0.15" />
        </pattern>

        <clipPath id="courtClip">
          <rect x={M} y={M} width={CW} height={CH} rx="4" />
        </clipPath>

        <linearGradient id="netglow" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="25%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="75%" stopColor="#FFFFFF" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>

        {blobs.map((b, i) => (
          <radialGradient key={i} id={`rg${i}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={heatColor(b.i)} stopOpacity={heatAlpha(b.i)} />
            <stop offset="42%" stopColor={heatColor(b.i)} stopOpacity={heatAlpha(b.i) * 0.68} />
            <stop offset="78%" stopColor={heatColor(b.i)} stopOpacity={heatAlpha(b.i) * 0.20} />
            <stop offset="100%" stopColor={heatColor(b.i)} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>

      <g transform={isHorizontal ? "translate(238, 125) rotate(-90) translate(-125, -238)" : undefined}>
        {/* Vibrant Blue Padel Turf Surface */}
        <rect x={M} y={M} width={CW} height={CH} fill="url(#padelturf)" rx="4" />
        <rect x={M} y={M} width={CW} height={CH} fill="url(#cgrid)" rx="4" />

        {/* Heatmap Blobs (Strictly clipped inside Court Turf Boundaries) */}
        <g clipPath="url(#courtClip)" filter="url(#hblur)">
          {blobs.map((b, i) => (
            <ellipse key={i} cx={b.x} cy={b.y} rx={b.r} ry={b.r * 0.85} fill={`url(#rg${i})`} />
          ))}
        </g>

        {/* Crisp White Court Lines */}
        <rect x={M} y={M} width={CW} height={CH} fill="none" stroke="#FFFFFF" strokeWidth="2.2" rx="4" />
        <rect x={M + 4} y={M + 4} width={CW - 8} height={CH - 8} fill="none" stroke="#FFFFFF" strokeWidth="0.7" strokeOpacity="0.30" />

        {/* Service lines */}
        <line x1={M} y1={SVC_T} x2={M + CW} y2={SVC_T} stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.9" />
        <line x1={M} y1={SVC_B} x2={M + CW} y2={SVC_B} stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.9" />

        {/* Center line */}
        <line x1={MID_X} y1={SVC_T} x2={MID_X} y2={SVC_B} stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.9" />

        {/* Net */}
        <rect x={M} y={NET_Y - 4} width={CW} height={8} fill="url(#netglow)" />
        <line x1={M} y1={NET_Y} x2={M + CW} y2={NET_Y} stroke="#FFFFFF" strokeWidth="2.6" />
        <rect x={M - 2.5} y={NET_Y - 6} width={5.5} height={12} rx="1.5" fill="#FFFFFF" />
        <rect x={M + CW - 3} y={NET_Y - 6} width={5.5} height={12} rx="1.5" fill="#FFFFFF" />

        {/* ── Layer: Ball Landing Points (OPPONENT SIDE ONLY) ────────────────── */}
        <g id="ball-landings-opponent-side">
          {ballLandings.map((b) => (
            <g key={`ball-${b.id}`}>
              {/* Shadow glow for contrast on blue court */}
              <circle
                cx={b.x}
                cy={b.y}
                r={b.size * 2.5}
                fill="#000000"
                opacity="0.25"
              />
              {/* Outer ring */}
              <circle
                cx={b.x}
                cy={b.y}
                r={b.size * 2}
                fill="none"
                stroke={b.color}
                strokeWidth="1.0"
                opacity="0.85"
              />
              {/* Inner solid landing point */}
              <circle
                cx={b.x}
                cy={b.y}
                r={b.size}
                fill={b.color}
                stroke="#FFFFFF"
                strokeWidth="0.5"
              />
              {/* Center bright core */}
              <circle
                cx={b.x}
                cy={b.y}
                r={b.size * 0.4}
                fill="#FFFFFF"
              />
            </g>
          ))}
        </g>

        {/* Vignette */}
        <rect x={M} y={M} width={CW} height={CH} fill="url(#vig)" rx="4" />
      </g>
    </svg>
  );
}

export function Heatmap({ player, analyticsData }: HeatmapProps) {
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

  const playerId = player?.playerId || `J${player?.id || 1}`;
  const isTeamB = playerId === 'J3' || playerId === 'J4';
  const realPos = analyticsData?.position?.[playerId];
  const realSummary = analyticsData?.summary?.[playerId];

  const totalShots = player?.shots || 0;
  const realShots = analyticsData?.shots?.[playerId];

  const realBlobs = useMemo((): Blob[] | null => {
    const cells = realPos?.heatmap_cells;
    if (!cells?.length) return null;
    const maxPct = Math.max(...cells.map((c) => c.pct));
    if (!maxPct) return null;
    return cells.map((c) => {
      const norm = c.pct / maxPct;
      // Force all heat to player's side (y<10 → bottom/RIGHT in horizontal)
      // like trajectory per-hit symmetry
      const cx = c.y >= 10 ? 10 - c.x : c.x;
      const cy = c.y >= 10 ? 20 - c.y : c.y;
      return {
        x: M + (cx / 10) * CW,
        y: M + ((20 - cy) / 20) * CH,
        r: 14 + norm * 32,
        i: Math.min(1, 0.3 + norm * 0.7),
      };
    });
  }, [realPos]);

  const realLandings = useMemo((): BallLanding[] | null => {
    const tm = realShots?.target_map;
    if (!tm?.length) return null;
    const typeColor: Record<string, string> = {
      floor_bounce: "#38BDF8",
      wall_Y0: "#F59E0B", wall_Y20: "#F59E0B",
      wall_X0: "#F59E0B", wall_X10: "#F59E0B",
      net_hit: "#EF4444",
      player_hit: "#10B981",
    };
    return tm.map((t, i) => {
      // Apply Team B symmetry, then force all dots to opponent's side (y>=10 → top/LEFT)
      let tx = isTeamB ? 10 - t.x : t.x;
      let ty = isTeamB ? 20 - t.y : t.y;
      if (ty < 10) { tx = 10 - tx; ty = 20 - ty; }
      return {
        id: i,
        x: M + (tx / 10) * CW,
        y: M + ((20 - ty) / 20) * CH,
        color: typeColor[t.type] || "#10B981",
        size: 2.2,
      };
    });
  }, [realShots, isTeamB]);

  const displayData = useMemo(() => {
    const total = realShots?.total ?? totalShots;
    if (realPos?.shot_status) {
      const ss = realPos.shot_status;
      const zones = [
        { label: "Rebond au sol", pct: ss.rebond_sol ?? 0, color: "#38BDF8", delta: "" },
        { label: "Retour direct", pct: ss.retour_direct ?? 0, color: "#10B981", delta: "" },
        { label: "Balle au filet", pct: ss.balle_au_filet ?? 0, color: "#EF4444", delta: "" },
        { label: "Directe vitre", pct: ss.directe_vitre ?? 0, color: "#F59E0B", delta: "" },
      ];
      const validPct = realPos.valid_pct ?? 84;
      return {
        zones,
        baselineRatio: validPct,
        netRatio: 100 - validPct,
        legend: [
          { label: "Retour direct", count: Math.round((ss.retour_direct ?? 0) * total / 100), color: "#10B981" },
          { label: "Rebond au sol", count: Math.round((ss.rebond_sol ?? 0) * total / 100), color: "#38BDF8" },
          { label: "Balle au filet", count: Math.round((ss.balle_au_filet ?? 0) * total / 100), color: "#EF4444" },
          { label: "Directe vitre", count: Math.round((ss.directe_vitre ?? 0) * total / 100), color: "#F59E0B" },
        ],
      };
    }
    return {
      zones: [],
      baselineRatio: 0,
      netRatio: 0,
      legend: null,
    };
  }, [realPos, realShots, totalShots]);

  const perfScore = realSummary?.overall_score ?? realPos?.performance_score ?? player?.performanceScore ?? 72;

  const speedVal = player?.maxSpeed ? `${player.maxSpeed}` : "-";
  const shotsVal = player?.shots ? `${player.shots}` : "-";
  const perfVal = `${perfScore}`;

  const quickStats = [
    { label: "Frappes", value: shotsVal, unit: "" },
    { label: "Couverture", value: realPos?.surface_pct != null ? `${realPos.surface_pct}` : '-', unit: realPos?.surface_pct != null ? '%' : '' },
    { label: "Vitesse Max", value: speedVal, unit: "km/h" },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="space-y-6"
    >
      {/* Court Heatmap & Metrics Layout */}
      <div className="flex flex-col lg:flex-row gap-5">
        {/* Left: Seamless Court Heatmap Card & Quick Stats */}
        <section className="flex-1 flex flex-col justify-between gap-0 rounded-2xl bg-card border border-border/80 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between py-2.5 px-4 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Map size={14} className="text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>
                Heatmap Terrain
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Orientation Toggle Button */}
              <button
                onClick={() => setOrientation(prev => prev === 'vertical' ? 'horizontal' : 'vertical')}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-mono font-medium border border-white/30 text-white transition-all cursor-pointer shadow-xs active:scale-95"
              >
                <RotateCw size={13} className="text-white" />
                <span>{orientation === 'vertical' ? 'Vertical ↕' : 'Horizontal ↔'}</span>
              </button>
              <InfoPopup {...SECTION_INFO.heatmap} />
            </div>
          </div>
          <div className="p-4 sm:p-5 flex flex-col gap-4">

          {/* Court SVG - Scalable Mobile Size */}
          <div className="flex flex-col items-center justify-center flex-1 py-1 gap-3 w-full">
            <CourtSVG
              orientation={orientation}
              blobs={realBlobs || []}
              ballLandings={realLandings || []}
            />

            {/* Ball Impacts Legend */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 py-2 px-3 sm:px-4 rounded-xl text-[11px] sm:text-xs font-mono text-muted-foreground bg-muted/20 border border-border/30 w-full max-w-xl">
              {(displayData.legend || []).map((item) => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color, boxShadow: `0 0 6px ${item.color}` }} />
                  <span className="font-medium text-foreground">{item.label} ({item.count})</span>
                </div>
              ))}
            </div>
          </div>


          {/* Quick Stat Tiles */}
          <div className="grid grid-cols-3 gap-2.5">
            {quickStats.map((s) => (
              <div
                key={s.label}
                className="rounded-xl p-3 bg-card/60 border border-border/60 text-center shadow-sm"
              >
                <div className="text-[10px] sm:text-xs text-muted-foreground mb-0.5 truncate">
                  {s.label}
                </div>
                <div className="text-sm sm:text-base font-extrabold text-foreground font-mono">
                  {s.value}
                  {s.unit && (
                    <span className="text-[9px] font-normal text-muted-foreground ml-0.5">
                      {s.unit}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          </div>
        </section>

        {/* Right: Metrics Panel */}
        <aside className="lg:w-80 flex flex-col gap-0 rounded-2xl bg-card/60 border border-border/60 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-cyan-500 to-blue-600">
            <div className="flex items-center gap-1.5">
              <BarChart3 size={13} className="text-white" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Statut des Frappes</span>
            </div>
            <InfoPopup {...SECTION_INFO.statut_frappes} />
          </div>
          {/* 4 Impact States Breakdown */}
          <div className="flex flex-col gap-2.5 p-4 sm:p-5">
            <div className="flex flex-col gap-3">
              {displayData.zones.map((z) => (
                <div key={z.label} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-muted-foreground text-[11px]">{z.label}</span>
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold font-mono text-xs" style={{ color: z.color }}>
                        {z.pct}%
                      </span>
                      <span className="text-[10px] text-muted-foreground/70">{z.delta}</span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${z.pct}%`,
                        backgroundColor: z.color,
                        boxShadow: `0 0 8px ${z.color}88`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-emerald-500 to-teal-600">
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Valides vs Fautes</span>
              <span className="text-[10px] font-mono text-white/80">{displayData.baselineRatio}%</span>
            </div>
            <InfoPopup {...SECTION_INFO.valides_fautes} />
          </div>

          {/* Valid Shots vs Direct Faults Ratio */}
          <div className="flex flex-col gap-2 px-4 sm:px-5 py-3">
            <div className="flex h-2.5 w-full rounded-full overflow-hidden gap-0.5">
              <div
                style={{
                  width: `${displayData.baselineRatio}%`,
                  backgroundColor: "#10B981",
                  boxShadow: "0 0 8px #10B98166",
                  borderRadius: "4px 0 0 4px",
                }}
              />
              <div
                style={{
                  width: `${displayData.netRatio}%`,
                  backgroundColor: "#EF4444",
                  boxShadow: "0 0 8px #EF444466",
                  borderRadius: "0 4px 4px 0",
                }}
              />
            </div>
            <div className="flex justify-between text-[10px] font-mono">
              <div className="flex flex-col">
                <span className="font-bold text-emerald-500">{displayData.baselineRatio}%</span>
                <span className="text-muted-foreground">Balles en jeu</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="font-bold text-red-500">{displayData.netRatio}%</span>
                <span className="text-muted-foreground">Fautes directes</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between px-3 py-2 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-1.5">
              <Activity size={13} className="text-white" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Score de Performance</span>
            </div>
            <InfoPopup {...SECTION_INFO.score_performance} />
          </div>

          {/* Performance Index Callout */}
          <div className="flex flex-col gap-1 px-4 sm:px-5 py-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-primary drop-shadow-[0_0_12px_hsl(var(--primary)/0.5)]">
                {perfVal}%
              </span>
              <span className="text-xs text-muted-foreground">/ 100%</span>
            </div>
            <div className="text-[10px] text-muted-foreground">
              Composite : frappes · couverture · vitesse · précision
            </div>
          </div>
        </aside>
      </div>
    </motion.div>
  );
}




