/**
 * Display mode of the analytics pages.
 *
 * - "full" (default): every metric the backend computes, for the team.
 * - "production": only the metrics that are reliable enough for players.
 *   Values that rest on uncertain detections (point outcomes, shot status,
 *   stroke types...) are hidden.
 *
 * Set at build time with VITE_DISPLAY_MODE=production.  In development the
 * URL can override it for testing: ?display=production or ?display=full.
 */
export type DisplayMode = 'production' | 'full';

function readDisplayMode(): DisplayMode {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    const fromUrl = new URLSearchParams(window.location.search).get('display');
    if (fromUrl === 'production' || fromUrl === 'full') return fromUrl;
  }
  return import.meta.env.VITE_DISPLAY_MODE === 'production' ? 'production' : 'full';
}

export const DISPLAY_MODE: DisplayMode = readDisplayMode();
export const IS_PRODUCTION = DISPLAY_MODE === 'production';

/** Shown for a value that was not measured: never a fake 0. */
export const MISSING = '—';

/** True when *v* is a real measured number. */
export function isMeasured(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** *v* with its unit, or "—" when it was not measured. */
export function fmt(v: number | null | undefined, unit = ''): string {
  if (!isMeasured(v)) return MISSING;
  return unit ? `${v}${unit.startsWith('%') ? '' : ' '}${unit}` : String(v);
}

