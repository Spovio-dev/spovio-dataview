import type { ShotStatus, ShotStatusKey } from '@/types/analytics';

/**
 * Display of a shot's status (backend: spovio_metrics/shots.py SHOT_STATUS).
 * One table for every view (court dots, status bars, trajectories), so the
 * same shot always gets the same label and colour.
 */
export const SHOT_STATUS_ORDER: ShotStatusKey[] = [
  'retour_direct',
  'rebond_sol',
  'balle_au_filet',
  'directe_vitre',
  'dehors',
  'faute_service',
  'incertain',
];

export const SHOT_STATUS_LABEL: Record<ShotStatusKey, string> = {
  rebond_sol: 'Rebond au sol',
  retour_direct: 'Retour direct',
  balle_au_filet: 'Balle au filet',
  directe_vitre: 'Directe vitre',
  dehors: 'Dehors',
  faute_service: 'Faute de service',
  incertain: 'Non déterminé',
};

export const SHOT_STATUS_COLOR: Record<ShotStatusKey, string> = {
  rebond_sol: '#38BDF8',
  retour_direct: '#10B981',
  balle_au_filet: '#EF4444',
  directe_vitre: '#F59E0B',
  dehors: '#A855F7',
  faute_service: '#EC4899',
  incertain: '#94A3B8',
};

/**
 * Bright colours of the trajectory arrows (Frappes tab, dark court): the
 * light palette chosen for readability, mapped to the statuses.
 */
export const TRAJECTORY_COLOR: Record<ShotStatusKey, string> = {
  rebond_sol: '#C8FF00',
  retour_direct: '#00FFB2',
  balle_au_filet: '#FF6B6B',
  directe_vitre: '#FFD93D',
  dehors: '#FF4757',
  faute_service: '#FF7AD9',
  incertain: '#CBD5E1',
};

/** Statuses always shown; dehors / faute_service / incertain only when the match has some */
const ALWAYS_SHOWN = new Set<ShotStatusKey>(['retour_direct', 'rebond_sol', 'balle_au_filet', 'directe_vitre']);

export function visibleStatuses(values: Partial<ShotStatus> | null | undefined): ShotStatusKey[] {
  return SHOT_STATUS_ORDER.filter((k) => ALWAYS_SHOWN.has(k) || (values?.[k] ?? 0) > 0);
}

export function statusLabel(type: string): string {
  return SHOT_STATUS_LABEL[type as ShotStatusKey] ?? type;
}

export function statusColor(type: string): string {
  return SHOT_STATUS_COLOR[type as ShotStatusKey] ?? SHOT_STATUS_COLOR.incertain;
}

export function trajectoryColor(type: string): string {
  return TRAJECTORY_COLOR[type as ShotStatusKey] ?? TRAJECTORY_COLOR.incertain;
}
