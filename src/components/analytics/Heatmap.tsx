import { memo, useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { BarChart3, RotateCw, Map, Clock, Play, Pause } from 'lucide-react';
import { InfoPopup } from './InfoPopup';
import { SECTION_INFO } from './sectionInfo';
import type { AnalyticsPlayer } from './PlayerSelector';
import type { MatchAnalytics } from '@/types/analytics';
import { SHOT_STATUS_COLOR, SHOT_STATUS_LABEL, courtStatuses, isShownStatus, statusColor } from '@/lib/shotStatus';
import { fmt } from '@/lib/displayMode';
import { formatMatchTime, useMatchReplay } from '@/hooks/useMatchReplay';
import { courtXShare } from '@/lib/court';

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

/** Cells (in metres, any half) and their weight → blobs in the player's half. */
function toBlobs(cells: { x: number; y: number; v: number }[]): Blob[] | null {
  if (!cells.length) return null;
  const maxV = Math.max(...cells.map((c) => c.v));
  if (!maxV) return null;
  return cells.map((c) => {
    const norm = c.v / maxV;
    // Force all heat to player's side (y<10 → bottom/RIGHT in horizontal)
    // like trajectory per-hit symmetry
    const cx = c.y >= 10 ? 10 - c.x : c.x;
    const cy = c.y >= 10 ? 20 - c.y : c.y;
    return {
      x: M + courtXShare(cx) * CW,
      y: M + ((20 - cy) / 20) * CH,
      r: 14 + norm * 32,
      i: Math.min(1, 0.3 + norm * 0.7),
    };
  });
}

/** Cells kept on the court, like the pre-computed heatmap (its top 200). */
const MAX_HEAT_CELLS = 200;

type BallLanding = {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  type: string;
  t_s: number | null;
};



interface CourtSVGProps {
  orientation: 'vertical' | 'horizontal';
  blobs: Blob[];
  ballLandings: BallLanding[];
  /** New dots pop in (during the replay) */
  animateDots?: boolean;
}

// ─── Court SVG ───────────────────────────────────────────────────────────────
// Memoised: the replay re-renders the card every frame, the court only when
// its heat slice or its dots change
const CourtSVG = memo(function CourtSVG({ orientation, blobs, ballLandings, animateDots = false }: CourtSVGProps) {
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
            <motion.g
              key={`ball-${b.id}`}
              initial={animateDots ? { opacity: 0, scale: 2.2 } : false}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
            >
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
            </motion.g>
          ))}
        </g>

        {/* Vignette */}
        <rect x={M} y={M} width={CW} height={CH} fill="url(#vig)" rx="4" />
      </g>
    </svg>
  );
});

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

  const realShots = analyticsData?.shots?.[playerId];

  const realBlobs = useMemo(
    () => toBlobs((realPos?.heatmap_cells ?? []).map((c) => ({ x: c.x, y: c.y, v: c.pct }))),
    [realPos],
  );

  const realLandings = useMemo((): BallLanding[] | null => {
    const tm = realShots?.target_map?.filter((t) => isShownStatus(t.type));
    if (!tm?.length) return null;
    return tm.map((t, i) => {
      // Apply Team B symmetry, then force all dots to opponent's side (y>=10 → top/LEFT)
      let tx = isTeamB ? 10 - t.x : t.x;
      let ty = isTeamB ? 20 - t.y : t.y;
      if (ty < 10) { tx = 10 - tx; ty = 20 - ty; }
      return {
        id: i,
        x: M + courtXShare(tx) * CW,
        y: M + ((20 - ty) / 20) * CH,
        color: statusColor(t.type),
        size: 2.2,
        type: t.type,
        t_s: t.t_s ?? null,
      };
    }).sort((a, b) => (a.t_s ?? Infinity) - (b.t_s ?? Infinity));
  }, [realShots, isTeamB]);

  // ── Replay: from 0 to the end of the match, the player's heat builds up
  // (time spent in each spot so far) and each dot appears at its shot ──
  const heatReplay = realPos?.heatmap_replay;
  const matchDuration = analyticsData?.duration_s || 0;
  const canReplay = matchDuration > 0
    && (!!heatReplay?.cells.length || !!realLandings?.some((b) => b.t_s != null));
  const replay = useMatchReplay(canReplay, playerId);
  const replayTime = (replay.progress / 100) * matchDuration;
  const replayShown = canReplay && replay.isActive;

  const allLandings = useMemo(() => realLandings ?? [], [realLandings]);
  // At the end of the replay every dot is shown (even a hit after the last video frame)
  const landingCut = replayShown && replay.progress < 100
    ? allLandings.filter((b) => b.t_s != null && b.t_s <= replayTime).length
    : allLandings.length;
  const shownLandings = useMemo(() => allLandings.slice(0, landingCut), [allLandings, landingCut]);

  // Slices of the match elapsed (a slice counts once the replay has entered
  // it); outside the replay the whole match.  The same per-frame positions
  // as the surface covered, so the end of the replay is the still heatmap.
  const heatSlices = !heatReplay
    ? null
    : replayShown
      ? Math.min(heatReplay.bins, Math.ceil(replayTime / heatReplay.bin_s))
      : heatReplay.bins;
  const replayBlobs = useMemo(() => {
    if (heatSlices == null || !heatReplay) return null;
    const cells = heatReplay.cells
      .map((c) => ({ x: c.x, y: c.y, v: c.s.reduce((sum, [i, sec]) => (i < heatSlices ? sum + sec : sum), 0) }))
      .filter((c) => c.v > 0)
      .sort((a, b) => b.v - a.v)
      .slice(0, MAX_HEAT_CELLS);
    return toBlobs(cells) ?? [];
  }, [heatReplay, heatSlices]);
  const blobs = replayBlobs ?? realBlobs ?? [];

  const displayData = useMemo(() => {
    if (realPos?.shot_status) {
      const ss = realPos.shot_status;
      // Counts come from the same per-shot calls as the court dots
      const counts = realShots?.status_counts;
      const keys = courtStatuses(counts ?? ss);
      // "Non déterminé" stays on the court legend (grey dots), not in the bars
      const zones = keys.filter((k) => k !== 'incertain').map((k) => ({
        label: SHOT_STATUS_LABEL[k], pct: ss[k] ?? 0, color: SHOT_STATUS_COLOR[k], delta: "",
      }));
      // During the replay the legend counts the dots shown so far
      const countOf = (k: string) => replayShown
        ? shownLandings.filter((b) => b.type === k).length
        : counts?.[k as keyof typeof counts] ?? 0;
      return {
        zones,
        legend: counts
          ? keys.map((k) => ({ label: SHOT_STATUS_LABEL[k], count: countOf(k), color: SHOT_STATUS_COLOR[k] }))
          : null,
      };
    }
    return {
      zones: [],
      legend: null,
    };
  }, [realPos, realShots, replayShown, shownLandings]);

  const speedVal = fmt(player?.maxSpeed);
  const shotsVal = fmt(player?.shots);

  const quickStats = [
    { label: "Frappes", value: shotsVal, unit: "" },
    { label: "Couverture", value: fmt(realPos?.surface_pct), unit: realPos?.surface_pct != null ? '%' : '' },
    { label: "Vitesse Max", value: speedVal, unit: player?.maxSpeed != null ? "km/h" : "" },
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
              {canReplay && (
                <button
                  onClick={() => (replay.isPlaying ? replay.stop() : replay.start())}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-mono font-medium border border-white/30 text-white transition-all cursor-pointer shadow-xs active:scale-95"
                  title={replay.isPlaying ? 'Arrêter la lecture' : 'Revoir les impacts du match dans l\'ordre'}
                >
                  {replay.isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  <span>{replay.isPlaying ? 'Pause' : 'Rejouer'}</span>
                </button>
              )}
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
            <div className="relative w-full flex justify-center">
              <CourtSVG
                orientation={orientation}
                blobs={blobs}
                ballLandings={shownLandings}
                animateDots={replay.isPlaying}
              />
              {replayShown && (replay.isPlaying || replay.progress < 100) && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/55 text-white text-[11px] font-mono font-semibold backdrop-blur-sm pointer-events-none">
                  <Clock size={11} />
                  <span>{formatMatchTime(replayTime)}</span>
                  <span className="text-white/70">· {shownLandings.length} impacts</span>
                </div>
              )}
            </div>

            {/* Timeline: from 0 to the end of the match */}
            {canReplay && (
              <div className="flex items-center gap-2 w-full max-w-xl">
                <button
                  onClick={replay.toggle}
                  className={`flex items-center justify-center w-8 h-8 rounded-xl transition-all cursor-pointer border shrink-0 ${
                    replay.isActive
                      ? 'bg-primary/10 text-primary border-primary/30'
                      : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                  }`}
                  title="Timeline"
                >
                  <Clock size={14} />
                </button>
                {replay.isActive && (
                  <>
                    <span className="text-[10px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={replay.progress}
                      onChange={(e) => replay.slide(Number(e.target.value))}
                      className="flex-1 h-1.5 accent-primary cursor-pointer"
                      aria-label="Moment du match"
                    />
                    <span className="text-[10px] font-mono text-primary font-bold whitespace-nowrap">
                      {formatMatchTime(replayTime)}
                    </span>
                    <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                      {shownLandings.length} / {realLandings?.length ?? 0}
                    </span>
                  </>
                )}
              </div>
            )}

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

        {/* Right: shot status (rests on the point outcomes) */}
        {(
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

        </aside>
        )}
      </div>
    </motion.div>
  );
}




