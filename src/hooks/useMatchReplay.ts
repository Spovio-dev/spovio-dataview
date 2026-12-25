import { useCallback, useEffect, useRef, useState } from 'react';

/** Length of a replay of the whole match, and the pause before it starts on opening. */
export const REPLAY_MS = 8000;
export const REPLAY_START_DELAY_MS = 500;

/**
 * Match replay shared by the court views (Heatmap, Trajectoires): a timeline
 * from 0 to 100 % of the match that runs on its own when the view opens (or
 * *resetKey* changes, e.g. the player), unless the system asks for reduced
 * motion.  `progress` is the share of the match shown; while `isActive` is
 * false the whole match is shown.
 */
export function useMatchReplay(enabled: boolean, resetKey: unknown) {
  const [progress, setProgress] = useState(100);
  const [isActive, setIsActive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    rafRef.current = null;
    timerRef.current = null;
    setIsPlaying(false);
  }, []);

  const start = useCallback((delayMs = 0) => {
    stop();
    setIsActive(true);
    setProgress(0);
    setIsPlaying(true);
    timerRef.current = window.setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / REPLAY_MS);
        setProgress(p * 100);
        if (p < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          rafRef.current = null;
          setIsPlaying(false);
        }
      };
      rafRef.current = requestAnimationFrame(step);
    }, delayMs);
  }, [stop]);

  useEffect(() => {
    if (!enabled) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    start(REPLAY_START_DELAY_MS);
    return stop;
  }, [resetKey, enabled, start, stop]);

  /** Timeline on/off; turning it on shows the whole match first. */
  const toggle = useCallback(() => {
    stop();
    setIsActive((on) => {
      if (!on) setProgress(100);
      return !on;
    });
  }, [stop]);

  const slide = useCallback((value: number) => {
    stop();
    setProgress(value);
  }, [stop]);

  return { progress, isActive, isPlaying, start, stop, toggle, slide };
}

/** m:ss */
export function formatMatchTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
