import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Target, Clock, Flame, Zap, Wind, Activity, RotateCw, Play, Pause } from 'lucide-react';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { InfoPopup } from '../InfoPopup';
import { SECTION_INFO } from '../sectionInfo';
import type { MatchAnalytics, Trajectory } from '@/types/analytics';
import { statusLabel, trajectoryColor } from '@/lib/shotStatus';
import { IS_PRODUCTION, MISSING, fmt, isMeasured } from '@/lib/displayMode';

interface TrajectoryItem {
  id: string;
  name: string;
  category: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  curveOffset?: number;
  color: string;
  speed: string;
  target: string;
  pct: string;
  isDashed?: boolean;
  t_s?: number;
}

interface CategoryMeta {
  id: string;
  label: string;
  trajectories: TrajectoryItem[];
}


interface PadelCourtCanvasProps {
  isHorizontal: boolean;
  trajectories: TrajectoryItem[];
}

function PadelCourtCanvas({ isHorizontal, trajectories }: PadelCourtCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 2, 3);
    const baseW = isHorizontal ? 476 : 250;
    const baseH = isHorizontal ? 250 : 476;

    canvas.width = Math.round(baseW * dpr);
    canvas.height = Math.round(baseH * dpr);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Fill entire canvas background with court blue
    const bgGrad = ctx.createLinearGradient(0, 0, 0, baseH);
    bgGrad.addColorStop(0, '#0284C7');
    bgGrad.addColorStop(1, '#0369A1');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, baseW, baseH);

    // 2. If horizontal, apply rotation around center
    if (isHorizontal) {
      ctx.translate(238, 125);
      ctx.rotate(-Math.PI / 2);
      ctx.translate(-125, -238);
    }

    // 3. Court turf surface
    const turfGrad = ctx.createLinearGradient(0, 18, 0, 458);
    turfGrad.addColorStop(0, '#0284C7');
    turfGrad.addColorStop(1, '#0369A1');
    ctx.fillStyle = turfGrad;
    ctx.fillRect(18, 18, 214, 440);

    // 4. Subtle grid pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 0.5;
    for (let x = 18; x <= 232; x += 21.4) {
      ctx.beginPath();
      ctx.moveTo(x, 18);
      ctx.lineTo(x, 458);
      ctx.stroke();
    }
    for (let y = 18; y <= 458; y += 22) {
      ctx.beginPath();
      ctx.moveTo(18, y);
      ctx.lineTo(232, y);
      ctx.stroke();
    }

    // 5. Glass wall border
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(16, 16, 218, 444);

    // 6. Court Lines (Perimeter, Service, Divider)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.0;
    ctx.strokeRect(18, 18, 214, 440);

    // Top Service Line (Opponent)
    ctx.beginPath();
    ctx.moveTo(18, 85);
    ctx.lineTo(232, 85);
    ctx.stroke();

    // Top Center Divider
    ctx.beginPath();
    ctx.moveTo(125, 85);
    ctx.lineTo(125, 238);
    ctx.stroke();

    // Net
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(14, 236, 222, 4);
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 1.0;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(14, 238);
    ctx.lineTo(236, 238);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bottom Service Line (Player)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(18, 391);
    ctx.lineTo(232, 391);
    ctx.stroke();

    // Bottom Center Divider
    ctx.beginPath();
    ctx.moveTo(125, 238);
    ctx.lineTo(125, 391);
    ctx.stroke();

    // 7. Trajectories (Clipped inside court)
    ctx.save();
    ctx.beginPath();
    ctx.rect(18, 18, 214, 440);
    ctx.clip();

    const isDense = trajectories.length > 30;

    for (let i = 0; i < trajectories.length; i++) {
      const traj = trajectories[i];
      const midX = (traj.startX + traj.endX) / 2 + (traj.curveOffset || 0);
      const midY = (traj.startY + traj.endY) / 2;

      // Halo for filtered views
      if (!isDense) {
        ctx.beginPath();
        ctx.moveTo(traj.startX, traj.startY);
        ctx.quadraticCurveTo(midX, midY, traj.endX, traj.endY);
        ctx.strokeStyle = traj.color;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.22;
        ctx.stroke();
        ctx.globalAlpha = 1.0;
      }

      // Main Vector
      ctx.beginPath();
      ctx.moveTo(traj.startX, traj.startY);
      ctx.quadraticCurveTo(midX, midY, traj.endX, traj.endY);
      ctx.strokeStyle = traj.color;
      ctx.lineWidth = isDense ? 1.25 : 1.65;
      ctx.globalAlpha = isDense ? 0.90 : 0.96;
      if (traj.isDashed) {
        ctx.setLineDash([3, 2]);
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1.0;

      // Direction Arrow Head
      const dx = traj.endX - midX;
      const dy = traj.endY - midY;
      const angle = Math.atan2(dy, dx);
      const arrowLen = isDense ? 4.8 : 5.8;

      ctx.save();
      ctx.translate(traj.endX, traj.endY);
      ctx.rotate(angle);
      ctx.fillStyle = traj.color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-arrowLen, -arrowLen * 0.55);
      ctx.lineTo(-arrowLen, arrowLen * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Start strike dot
      ctx.beginPath();
      ctx.arc(traj.startX, traj.startY, isDense ? 1.8 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = traj.color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.6;
      ctx.stroke();

      // End landing dot
      ctx.beginPath();
      ctx.arc(traj.endX, traj.endY, isDense ? 2.0 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = traj.color;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    ctx.restore(); // restore clip
    ctx.restore(); // restore scale & rotation
  }, [isHorizontal, trajectories]);

  return (
    <canvas
      ref={canvasRef}
      className={
        isHorizontal
          ? "w-full max-w-[620px] md:max-w-[700px] lg:max-w-[760px] h-auto rounded-xl select-none shadow-md"
          : "w-full max-w-[280px] sm:max-w-[360px] md:max-w-[420px] h-auto max-h-[540px] rounded-xl select-none shadow-md"
      }
      style={{ aspectRatio: isHorizontal ? '476 / 250' : '250 / 476' }}
    />
  );
}

/** The match replay on opening the tab: shots appear in time order. */
const REPLAY_MS = 8000;
const REPLAY_START_DELAY_MS = 500;

interface ShotsTabProps {
  player: AnalyticsPlayer;
  analyticsData?: MatchAnalytics;
}

export function ShotsTab({ player, analyticsData }: ShotsTabProps) {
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

  const isHorizontal = orientation === 'horizontal';
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Real backend data
  const playerId = player.playerId || `J${player.id}`;
  const realData = analyticsData?.shots?.[playerId];

  const { dynamicShotData, dynamicCategoryMap, maxSmashStr, avgSpeedStr, bounceToHitAvg, bounceToHitMin, realTopShots, totalShots, hasRealTrajectories, matchDuration } = useMemo(() => {
    const total = realData?.total ?? player.shots ?? 0;

    // Real counts per zone (they sum to the total shots)
    const hz = realData?.hit_zone;
    const sData = hz ? [
      { name: 'Fond de court', value: hz.counts?.back ?? Math.round(total * hz.back_pct / 100), color: '#0066FF' },
      { name: 'Mi-court', value: hz.counts?.mid ?? Math.round(total * hz.mid_pct / 100), color: '#F97316' },
      { name: 'Au filet', value: hz.counts?.net ?? Math.round(total * hz.net_pct / 100), color: '#00D98B' },
    ] : [];

    const map: Record<string, CategoryMeta> = {
      all: { id: 'all', label: `Toutes les trajectoires (0)`, trajectories: [] },
    };

    const maxSmash = realData?.speed_max_kmh ? Math.round(realData.speed_max_kmh) : null;
    const avgSpd = realData?.speed_avg_kmh ? Math.round(realData.speed_avg_kmh) : null;

    // Ball's previous bounce (or net crossing) → player's hit: time available to play the ball
    const bthAvg = realData?.bounce_to_hit_avg_s ? `${realData.bounce_to_hit_avg_s} s` : MISSING;
    const bthMin = realData?.bounce_to_hit_min_s ? `${realData.bounce_to_hit_min_s} s` : MISSING;

    const rTopShots = realData?.best_shots?.length ? realData.best_shots.map((s, i) => ({
      id: s.rank || i + 1,
      type: `${s.name} ${Math.round(s.speed_kmh)} km/h`,
      time: s.time || '—',
      icon: [Flame, Zap, Target, Wind, Activity][i % 5],
      iconColor: ['text-primary', 'text-cyan-500', 'text-emerald-500', 'text-primary', 'text-cyan-500'][i % 5],
    })) : null;

    if (realData?.trajectories?.length) {
      const scaleX = (x: number) => 18 + (x / 10.0) * 214;
      const scaleY = (y: number) => 18 + ((20.0 - y) / 20.0) * 440;

      const realTrajs: TrajectoryItem[] = realData.trajectories.map((t: Trajectory, i: number) => {
        const flip = t.startY > 10;
        const sx = flip ? 10 - t.startX : t.startX;
        const sy = flip ? 20 - t.startY : t.startY;
        const ex = flip ? 10 - t.endX : t.endX;
        const ey = flip ? 20 - t.endY : t.endY;
        return {
        id: `real-${i}`,
        name: statusLabel(t.type),
        category: 'all',
        startX: scaleX(sx),
        startY: scaleY(sy),
        endX: scaleX(ex),
        endY: scaleY(ey),
        curveOffset: (Math.sin(i * 1.7) * 15),
        color: trajectoryColor(t.type),
        speed: isMeasured(t.speed_kmh) ? `${Math.round(t.speed_kmh)} km/h` : MISSING,
        target: statusLabel(t.type),
        pct: `${realData.trajectories.length} coups`,
        isDashed: t.is_fault,
        t_s: t.t_s,
      }; });

      map.all = { id: 'all', label: `Toutes les trajectoires (${realTrajs.length})`, trajectories: realTrajs };
    }

    return {
      dynamicShotData: sData,
      dynamicCategoryMap: map,
      maxSmashStr: fmt(maxSmash, 'km/h'),
      avgSpeedStr: fmt(avgSpd, 'km/h'),
      bounceToHitAvg: bthAvg,
      bounceToHitMin: bthMin,
      realTopShots: rTopShots,
      totalShots: total,
      hasRealTrajectories: !!realData?.trajectories?.length,
      matchDuration: analyticsData?.duration_s || 0,
    };
  }, [player, realData, analyticsData]);

  // Zone shares to 0.1 %, largest remainder: they always add up to 100 %
  const zoneShares = useMemo((): (number | null)[] => {
    const total = dynamicShotData.reduce((sum, z) => sum + z.value, 0);
    if (total <= 0) return dynamicShotData.map(() => null);
    const raw = dynamicShotData.map((z) => (z.value / total) * 1000);
    const floors = raw.map(Math.floor);
    let left = 1000 - floors.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - floors[i], i] as const).sort((a, b) => b[0] - a[0])
      .forEach(([, i]) => { if (left > 0) { floors[i] += 1; left -= 1; } });
    return floors.map((f) => f / 10);
  }, [dynamicShotData]);

  const currentCategoryMeta = dynamicCategoryMap[selectedCategory] || dynamicCategoryMap.all;
  const [timeSliderValue, setTimeSliderValue] = useState<number>(100);
  const [isTimeFilterActive, setIsTimeFilterActive] = useState(false);

  // ── Replay: the timeline runs from 0 to the end of the match ──
  const [isPlaying, setIsPlaying] = useState(false);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopReplay = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    rafRef.current = null;
    timerRef.current = null;
    setIsPlaying(false);
  }, []);

  const startReplay = useCallback((delayMs = 0) => {
    stopReplay();
    setIsTimeFilterActive(true);
    setTimeSliderValue(0);
    setIsPlaying(true);
    timerRef.current = window.setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        const progress = Math.min(1, (now - t0) / REPLAY_MS);
        setTimeSliderValue(progress * 100);
        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          setIsPlaying(false);
        }
      };
      rafRef.current = requestAnimationFrame(step);
    }, delayMs);
  }, [stopReplay]);

  // Plays once each time the tab opens (or the player changes); skipped
  // when the system asks for reduced motion
  useEffect(() => {
    if (!hasRealTrajectories || !matchDuration) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    startReplay(REPLAY_START_DELAY_MS);
    return stopReplay;
  }, [playerId, hasRealTrajectories, matchDuration, startReplay, stopReplay]);

  const toggleTimeline = () => {
    stopReplay();
    if (!isTimeFilterActive) setTimeSliderValue(100);
    setIsTimeFilterActive(!isTimeFilterActive);
  };
  const onSlide = (value: number) => {
    stopReplay();
    setTimeSliderValue(value);
  };

  const allTrajs = currentCategoryMeta.trajectories;
  const activeTrajectories = useMemo(() => {
    if (!isTimeFilterActive || !hasRealTrajectories || !matchDuration) return allTrajs;
    const maxTime = (timeSliderValue / 100) * matchDuration;
    return allTrajs.filter(t => t.t_s != null && t.t_s <= maxTime);
  }, [allTrajs, timeSliderValue, isTimeFilterActive, hasRealTrajectories, matchDuration]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Trajectories & Target Map */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Trajectoires & Cibles Adverses</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOrientation(prev => prev === 'horizontal' ? 'vertical' : 'horizontal')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-mono text-white/90 hover:text-white transition-colors border border-white/20 cursor-pointer"
              title="Changer l'orientation"
            >
              <RotateCw size={12} />
              <span className="hidden sm:inline">{isHorizontal ? 'Verticale' : 'Horizontale'}</span>
            </button>
            <InfoPopup {...SECTION_INFO.trajectoires} />
          </div>
        </div>
        <div className="p-4 sm:p-6 space-y-4">

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden pb-1">
          {/* The AI gives no stroke type (forehand, volley, smash...): no stroke filter */}
          {[
            { id: 'all', label: `Toutes les trajectoires (${totalShots})` },
          ].map((tab) => {
            const isActive = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setSelectedCategory(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
          {hasRealTrajectories && matchDuration > 0 && (
            <button
              onClick={() => (isPlaying ? stopReplay() : startReplay())}
              className="ml-auto flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-semibold whitespace-nowrap cursor-pointer border border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
              title={isPlaying ? 'Arrêter la lecture' : 'Revoir le match frappe par frappe'}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
              <span>{isPlaying ? 'Pause' : 'Rejouer'}</span>
            </button>
          )}
        </div>

        {/* Time Slider */}
        {hasRealTrajectories && matchDuration > 0 && isHorizontal && (
          <div className="flex items-center gap-3 px-1">
            <button
              onClick={toggleTimeline}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-mono font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                isTimeFilterActive
                  ? 'bg-primary/10 text-primary border-primary/30'
                  : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
              }`}
            >
              <Clock size={12} />
              <span className="hidden sm:inline">Timeline</span>
            </button>
            {isTimeFilterActive && (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-[10px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={timeSliderValue}
                  onChange={(e) => onSlide(Number(e.target.value))}
                  className="flex-1 h-1.5 accent-primary cursor-pointer"
                />
                <span className="text-[10px] font-mono text-primary font-bold whitespace-nowrap">
                  {formatTime((timeSliderValue / 100) * matchDuration)}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground px-1.5 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                  {activeTrajectories.length} / {allTrajs.length}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Padel Court Directional Trajectory Map Canvas */}
        <div className="relative w-full rounded-2xl overflow-hidden bg-gradient-to-b from-card to-muted/20 border border-border/70 p-2.5 sm:p-4 flex flex-col items-center justify-center shadow-xl">
          <div className={`flex w-full ${!isHorizontal && hasRealTrajectories && matchDuration > 0 ? 'flex-col sm:flex-row items-center sm:items-stretch justify-center gap-2' : 'items-center justify-center'}`}>
            <div className="relative w-full flex justify-center">
              <PadelCourtCanvas isHorizontal={isHorizontal} trajectories={activeTrajectories} />
              {isTimeFilterActive && (isPlaying || timeSliderValue < 100) && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2 py-1 rounded-lg bg-black/55 text-white text-[11px] font-mono font-semibold backdrop-blur-sm pointer-events-none">
                  <Clock size={11} />
                  <span>{formatTime((timeSliderValue / 100) * matchDuration)}</span>
                  <span className="text-white/70">· {activeTrajectories.length} frappes</span>
                </div>
              )}
            </div>
            {!isHorizontal && hasRealTrajectories && matchDuration > 0 && (
              <>
                {/* Desktop: vertical timeline beside court */}
                <div className="hidden sm:flex flex-col items-center py-2 shrink-0 gap-1.5">
                  <button
                    onClick={toggleTimeline}
                    className={`flex items-center justify-center w-8 h-8 rounded-xl text-[10px] font-mono font-semibold transition-all cursor-pointer border ${
                      isTimeFilterActive
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                    }`}
                    title="Timeline"
                  >
                    <Clock size={14} />
                  </button>
                  {isTimeFilterActive && (
                    <>
                      <span className="text-[8px] font-mono text-muted-foreground px-1 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                        {activeTrajectories.length}/{allTrajs.length}
                      </span>
                      <span className="text-[9px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={timeSliderValue}
                        onChange={(e) => onSlide(Number(e.target.value))}
                        className="flex-1 accent-primary cursor-pointer"
                        style={{ writingMode: 'vertical-lr' }}
                      />
                      <span className="text-[9px] font-mono text-primary font-bold whitespace-nowrap">
                        {formatTime((timeSliderValue / 100) * matchDuration)}
                      </span>
                    </>
                  )}
                </div>
                {/* Mobile: horizontal timeline below court */}
                <div className="flex sm:hidden items-center gap-2 w-full mt-1">
                  <button
                    onClick={toggleTimeline}
                    className={`flex items-center justify-center w-8 h-8 rounded-xl text-[10px] font-mono font-semibold transition-all cursor-pointer border shrink-0 ${
                      isTimeFilterActive
                        ? 'bg-primary/10 text-primary border-primary/30'
                        : 'bg-muted/50 text-muted-foreground border-border/60 hover:text-foreground hover:bg-muted'
                    }`}
                    title="Timeline"
                  >
                    <Clock size={14} />
                  </button>
                  {isTimeFilterActive && (
                    <>
                      <span className="text-[9px] font-mono text-muted-foreground whitespace-nowrap">0:00</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={timeSliderValue}
                        onChange={(e) => onSlide(Number(e.target.value))}
                        className="flex-1 h-1.5 accent-primary cursor-pointer"
                      />
                      <span className="text-[9px] font-mono text-primary font-bold whitespace-nowrap">
                        {formatTime((timeSliderValue / 100) * matchDuration)}
                      </span>
                      <span className="text-[8px] font-mono text-muted-foreground px-1 py-0.5 rounded bg-muted/60 border border-border/40 whitespace-nowrap">
                        {activeTrajectories.length}/{allTrajs.length}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Active Trajectories Legend List */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mt-3 pt-3 border-t border-border/50 w-full">
            {(() => {
              const groups = Array.from(new Set(activeTrajectories.map((t) => t.name))).map((uniqueName) => {
                const matching = activeTrajectories.filter((t) => t.name === uniqueName);
                return { name: uniqueName, count: matching.length, color: matching[0].color };
              });
              return groups.map((g, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs font-mono bg-muted/40 px-2.5 py-1.5 rounded-lg border border-border/40 shadow-2xs">
                  <span className="w-3 h-3 rounded-full shrink-0 ring-1 ring-white/20" style={{ backgroundColor: g.color }} />
                  <span className="font-semibold text-foreground">{g.name} ({g.count})</span>
                </div>
              ));
            })()}
          </div>

        </div>

        </div>
      </motion.div>

      {/* Shot Distribution */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>
              {realData?.hit_zone ? 'Répartition Par Zone De Frappe' : 'Répartition Des Frappes'} ({totalShots} total)
            </span>
          </div>
          <InfoPopup {...SECTION_INFO.repartition_frappes} />
        </div>
        <div className="p-4 sm:p-6">

        <div className="space-y-2">
          {dynamicShotData.map((shot, index) => {
            // Shares of the zone counts: never NaN when nothing was counted
            const pct = zoneShares[index] ?? null;
            return (
            <div key={index} className="flex items-center justify-between text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: shot.color }} />
                <span>{shot.name}</span>
              </div>
              <div className="flex items-center gap-2 sm:gap-3">
                <div className="w-20 sm:w-24 h-2 bg-muted rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct ?? 0}%` }}
                    transition={{ duration: 1, delay: 0.2 + index * 0.1 }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: shot.color }}
                  />
                </div>
                <span className="text-xs sm:text-sm font-bold min-w-[55px] sm:min-w-[60px] text-right font-mono">
                  {shot.value} ({pct == null ? MISSING : `${pct.toFixed(1)}%`})
                </span>
              </div>
            </div>
            );
          })}
        </div>
        </div>
      </motion.div>

      {/* Speed & bounce-to-hit Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <MetricCard
          icon={<Target className="w-5 h-5 text-primary" />}
          label="Vitesse"
          value={avgSpeedStr}
          subValue="Moyenne"
          badge={{ text: maxSmashStr, label: 'Max' }}
          color="cyan"
          infoKey="vitesse_frappe"
        />
        <MetricCard
          icon={<Clock className="w-5 h-5 text-emerald-500" />}
          label="Rebond → frappe"
          value={bounceToHitAvg}
          subValue="Délai moyen"
          badge={{ text: bounceToHitMin, label: 'Min' }}
          color="emerald"
          infoKey="reaction_frappe"
        />
      </div>

      {/* Hit Aiming & Possession (from backend) */}
      {realData && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Direction & Possession</span>
            </div>
            <InfoPopup {...SECTION_INFO.direction_possession} />
          </div>
          <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-primary/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-primary">{fmt(realData.possession_pct, '%')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Possession</p>
            </div>
            {/* Where the ball lands, seen by the hitter (right / centre / left of his side) */}
            <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-emerald-500">{fmt(realData.hit_aiming?.drive_side_pct, '%')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Vers la droite</p>
            </div>
            <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-cyan-500">{fmt(realData.hit_aiming?.center_pct, '%')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Au centre</p>
            </div>
            <div className="bg-purple-500/10 rounded-xl p-3 text-center">
              <p className="text-xl font-extrabold text-purple-500">{fmt(realData.hit_aiming?.backhand_side_pct, '%')}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase">Vers la gauche</p>
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
            Zone visée : d'après l'impact de la balle, vue par le joueur qui frappe
          </p>
          {realData.avg_height_over_net > 0 && (
            <div className="flex items-center justify-between bg-muted/30 rounded-xl px-4 py-2.5">
              <span className="text-xs font-semibold text-muted-foreground uppercase flex items-center gap-1.5">Hauteur moy. au-dessus du filet</span>
              <span className="text-sm font-extrabold text-foreground">{realData.avg_height_over_net} m</span>
            </div>
          )}
          </div>
        </motion.div>
      )}


      {/* Enriched metrics (from optional CSVs) */}
      {(() => {
        const enriched = analyticsData?.enriched?.[playerId];
        if (!enriched) return null;
        const fhbh = enriched.forehand_backhand;
        const power = enriched.power_ratio;
        const contact = enriched.contact_quality;
        const targeting = enriched.targeting;
        const teamRepeat = enriched.team_repeat;
        const hasAny = (fhbh?.forehand_pct ?? 0) > 0 || (power?.avg_ratio ?? 0) > 0 || (contact?.total_analyzed ?? 0) > 0 || Object.keys(targeting?.targets_pct ?? {}).length > 0;
        if (!hasAny) return null;
        return (
          <>
            {/* Forehand/backhand, power, contact quality and partner interceptions:
                not reliable enough, hidden in production */}
            {!IS_PRODUCTION && ((fhbh?.forehand_pct ?? 0) > 0 || (power?.avg_ratio ?? 0) > 0
              || (contact?.total_analyzed ?? 0) > 0 || (teamRepeat?.count ?? 0) > 0) && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Analyse Avancée des Frappes</span>
                  </div>
                  <InfoPopup {...SECTION_INFO.analyse_avancee} />
                </div>
                <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {(fhbh?.forehand_pct ?? 0) > 0 && (
                    <>
                      <div className="bg-primary/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-primary">{fhbh.forehand_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Coup droit</p>
                      </div>
                      <div className="bg-purple-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-purple-500">{fhbh.backhand_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Revers</p>
                      </div>
                    </>
                  )}
                  {(power?.avg_ratio ?? 0) > 0 && (
                    <>
                      <div className="bg-orange-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-orange-500">×{power.avg_ratio}</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Ratio puissance moy.</p>
                      </div>
                      <div className="bg-emerald-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-emerald-500">{power.accelerating_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Frappes accélérées</p>
                      </div>
                    </>
                  )}
                  {(contact?.total_analyzed ?? 0) > 0 && (
                    <>
                      <div className="bg-cyan-500/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-cyan-500">{contact.clean_hit_pct}%</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Frappes propres</p>
                      </div>
                      <div className="bg-primary/10 rounded-xl p-3 text-center">
                        <p className="text-xl font-extrabold text-primary">{(contact.avg_distance_m * 100).toFixed(1)} cm</p>
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase">Distance moy. balle-poignet</p>
                      </div>
                    </>
                  )}
                  {(teamRepeat?.count ?? 0) > 0 && (
                    <div className="bg-amber-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-amber-500">{teamRepeat.count}</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Interceptions partenaire</p>
                    </div>
                  )}
                </div>
                {fhbh?.hand && (
                  <div className="flex items-center justify-between bg-muted/30 rounded-xl px-4 py-2.5">
                    <span className="text-xs font-semibold text-muted-foreground uppercase">Main dominante</span>
                    <span className="text-sm font-extrabold text-foreground">{fhbh.hand === 'R' ? 'Droitier' : 'Gaucher'}</span>
                  </div>
                )}
                </div>
              </motion.div>
            )}

            {/* Targeting */}
            {targeting?.targets_pct && Object.keys(targeting.targets_pct).length > 0 && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
                className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-white" />
                    <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Ciblage Adversaire</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <InfoPopup {...SECTION_INFO.ciblage} />
                  </div>
                </div>
                <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  {Object.entries(targeting.targets_pct).map(([opp, pct]) => (
                    <div key={opp} className="bg-orange-500/10 rounded-xl p-3 text-center">
                      <p className="text-xl font-extrabold text-orange-500">{pct}%</p>
                      <p className="text-[10px] text-muted-foreground font-semibold uppercase">Vers Player {opp.replace('J', '')}</p>
                    </div>
                  ))}
                </div>
                </div>
              </motion.div>
            )}
          </>
        );
      })()}
    </div>
  );
}

