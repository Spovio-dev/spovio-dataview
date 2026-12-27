/**
 * Display mode of the analytics pages.
 *
 * - "production" (default): the player version, every page but no
 *   "Non déterminé" shot or point and no note on the uncertain points (they
 *   still count in the score).
 * - "full": the team version, with everything the backend computes.
 *
 * The address decides: add ?display=full to see the full version; without
 * it (or with ?display=production) the production version is shown.
 * VITE_DISPLAY_MODE=full at build time makes "full" the default instead.
 */
export type DisplayMode = 'production' | 'full';

/** The mode an address asks for (its ?display=…, else the default). */
export function modeFromSearch(search: string): DisplayMode {
  const fromUrl = new URLSearchParams(search).get('display');
  if (fromUrl === 'production' || fromUrl === 'full') return fromUrl;
  return import.meta.env.VITE_DISPLAY_MODE === 'full' ? 'full' : 'production';
}

/** Read once per page load; <DisplayModeGuard /> reloads the page when an
 *  in-app navigation lands on an address asking for the other mode. */
export const DISPLAY_MODE: DisplayMode = modeFromSearch(
  typeof window !== 'undefined' ? window.location.search : '',
);
export const IS_PRODUCTION = DISPLAY_MODE === 'production';
/** "Non déterminé" shots / points and the uncertain-point notes are shown (not in production). */
export const SHOW_UNCERTAIN = !IS_PRODUCTION;
// Forehand / backhand: not checked on video yet, so team version only
export const SHOW_STROKE_SIDE = !IS_PRODUCTION;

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

