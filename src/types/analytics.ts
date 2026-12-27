/**
 * Shape of GET /api/analytics/match/:id, as produced by the backend
 * (backend/spovio_metrics/pipeline.py — compute_all). Keep both in sync.
 *
 * Per-player sections are keyed by player id ("J1".."J4"), team sections by
 * team ("A" = J1/J2, "B" = J3/J4).
 */

export type PlayerKey = 'J1' | 'J2' | 'J3' | 'J4';
export type TeamKey = 'A' | 'B';
export type PerPlayer<T> = Record<string, T>;

// ── Position ────────────────────────────────────────────────────────────
export interface TimelinePoint {
  time: string;
  /** 3 = at the net, 1.5 = mid-court, 0 = back wall; null = no tracking in that slice */
  zone: number | null;
  /** Mean distance to the net over the slice (m) */
  dist_net_m: number | null;
}

export interface HeatmapCell {
  x: number;
  y: number;
  pct: number;
}

/**
 * Status of a shot, decided by the points rule (judge_shot / rally outcomes):
 * rebond_sol + retour_direct = in play; balle_au_filet, directe_vitre,
 * dehors and faute_service (missed 1st serve, kind not seen) = faults;
 * incertain = call resting on a doubtful AI detection.
 */
export type ShotStatusKey =
  | 'rebond_sol'
  | 'retour_direct'
  | 'balle_au_filet'
  | 'directe_vitre'
  | 'dehors'
  | 'faute_service'
  | 'incertain';

/** Share (%) or count of the shots per status; shares sum to 100 */
export type ShotStatus = Record<ShotStatusKey, number>;

export interface PositionData {
  timeline: TimelinePoint[];
  surface_pct: number;
  dist_to_net_m: number | null; // null: not measured
  total_shots: number;
  shot_status: ShotStatus;
  /** valid_pct + fault_pct + uncertain_pct = 100 */
  valid_pct: number;
  fault_pct: number;
  uncertain_pct: number;
  /** Court zone from the distance to the net: "FILET" (<3 m), "MI-COURT" (<6 m), "FOND DE COURT" */
  role: string;
  performance_score: number;
  highlight: string;
  speed_avg_kmh: number;
  distance_km: number;
  speed_max_kmh: number;
  coverage: { horizontal_pct: number; vertical_pct: number };
  zones: { attack_pct: number; defense_pct: number; transition_pct: number };
  heatmap_cells: HeatmapCell[];
  /** Time spent per 0.5 m cell of the player's half, slice by slice (Heatmap replay) */
  heatmap_replay?: HeatmapReplay | null;
}

export interface HeatmapReplay {
  /** Length of a slice (s) and number of slices over the video */
  bin_s: number;
  bins: number;
  /** Cell centre (m) and its [slice index, seconds] pairs */
  cells: { x: number; y: number; s: [number, number][] }[];
}

// ── Intensity ───────────────────────────────────────────────────────────
export interface Peak {
  value: number;
  time: string;
  /** Label of the acceleration_timeline point holding the peak */
  tick?: string;
}

export interface IntensityData {
  score: number;
  distribution: { faible: number; moyen: number; eleve: number };
  sprints: { count: number; distance_m: number; max_speed_kmh: number };
  sprint_distribution: { short_0_1s: number; long_1_3s: number; over_3s: number };
  player_load: number;
  calories_kcal: number;
  effective_time_min: number;
  total_time_min: number;
  recovery_hours: string;
  acceleration_timeline: Array<{ time: string; acc: number; dec: number }>;
  peak_accel: Peak;
  peak_decel: Peak;
  /** Opponent hit → player starts moving */
  reaction_time: { avg_s: number | null; min_s: number | null; max_s: number | null; samples: number };
  fatigue: { first_half_kmh: number | null; second_half_kmh: number | null; change_pct: number | null };
}

// ── Shots ───────────────────────────────────────────────────────────────
/** Trajectory / target type: the shot's status */
export type LandingType = ShotStatusKey;

export interface Trajectory {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  type: LandingType;
  speed_kmh: number | null; // null: speed unknown or above the 180 km/h cap
  is_fault: boolean;
  t_s: number;
}

export interface TargetPoint {
  x: number;
  y: number;
  type: LandingType;
  is_fault: boolean;
  /** Time of the hit (s), as in Trajectory.t_s: drives the Heatmap replay */
  t_s?: number;
}

export interface BestShot {
  rank: number;
  name: string;
  speed_kmh: number;
  time: string;
  description: string;
}

export interface ShotsData {
  total: number;
  by_type: Record<string, number> | null;
  speed_avg_kmh: number;
  speed_max_kmh: number;
  /** Ball's previous bounce / net crossing → player's hit (time to play the ball) */
  bounce_to_hit_avg_s: number;
  bounce_to_hit_min_s: number;
  trajectories: Trajectory[];
  target_map: TargetPoint[];
  best_shots: BestShot[];
  possession_pct: number | null;
  hit_aiming: { drive_side_pct: number | null; backhand_side_pct: number | null; center_pct: number | null };
  avg_height_over_net: number | null;
  speed_by_type: Record<string, number> | null;
  /** Shots whose fault is sure; equals the points lost on the player's errors */
  fault_count: number;
  /** Missed 1st serves among the faults (they are not points) */
  first_serve_faults: number;
  status_counts: ShotStatus;
  status_pct: ShotStatus;
  valid_pct: number;
  fault_pct: number;
  uncertain_pct: number;
  hit_zone: {
    net_pct: number;
    mid_pct: number;
    back_pct: number;
    counts: { net: number; mid: number; back: number };
  };
  ball_height: { avg_max_m: number | null; high_ball_pct: number | null; total_analyzed: number };
}

// ── Contribution ────────────────────────────────────────────────────────
export interface ContributionData {
  /** Points won where the player hit the team's last ball (own winner or induced error) */
  positive_pct: number;
  /** Points lost on the player's own error */
  negative_pct: number;
  /** Breakdown of the team's points lost (sums to 100) */
  how_you_lose: {
    net_errors_pct: number;
    wall_errors_pct: number;
    partner_errors_pct: number;
    opponent_winners_pct: number;
    /** Points resting on a doubtful AI detection, credited to nobody */
    uncertain_pct: number;
  };
  /** Breakdown of the team's points won (sums to 100) */
  how_you_win: {
    winners_pct: number;
    partner_winners_pct: number;
    opponent_errors_pct: number;
    /** Points resting on a doubtful AI detection, credited to nobody */
    uncertain_pct: number;
  };
  points_played: number;
  points_won: number;
  points_lost: number;
  uncertain_points: number;
  net_approach: { total: number; wins: number; win_pct: number };
}

// ── Serve & returns ─────────────────────────────────────────────────────
export interface ServeData {
  total: number;
  avg_speed_kmh: number;
  max_speed_kmh: number;
  winners_pct: number;
  first_serve_pct: number;
  second_serve_count: number;
  faults_detected: number;
  aiming: { t_pct: number; body_pct: number; wall_pct: number };
}

export interface ReturnData {
  total: number;
  errors_pct: number;
  types: { flat_pct: number; short_lob_pct: number; long_lob_pct: number };
}

export interface ServeReturnsData {
  serve: ServeData;
  returns: ReturnData;
  serve_plus_one: { avg_speed_kmh: number | null; net_approach_pct: number | null };
}

// ── Team ────────────────────────────────────────────────────────────────
export interface TeamData {
  sync_score: number | null;
  avg_distance_m: number | null;
  formation_def_pct: number;
  formation_off_pct: number;
  distance_timeline: Array<{ time: string; distance: number }>;
  zone_distribution: { optimal_5_7m: number; too_far_7m: number; too_close_5m: number };
  /** Optimal partner distance band [min, max] in metres */
  optimal_band_m: [number, number];
  effort_split: Record<string, number | null>;
  effort_details: {
    frappes: Record<string, number | null>;
    distance: Record<string, number | null>;
    sprints: Record<string, number | null>;
  };
  advice: string;
  coordination: {
    avg_dist_m: number | null;
    x_spread_m: number | null;
    y_spread_m: number | null;
    both_net_pct: number | null;
    both_back_pct: number | null;
  };
}

export interface TeamMatchStats {
  points_won: number;
  points_total: number;
  points_won_pct: number;
  serve_won: number;
  serve_total: number;
  serve_won_pct: number;
  return_won: number;
  return_total: number;
  return_won_pct: number;
  longest_streak: number;
  aces: number;
  double_faults: number;
  first_serve_won: number;
  first_serve_total: number;
  first_serve_won_pct: number;
  second_serve_won: number;
  second_serve_total: number;
  second_serve_won_pct: number;
  service_games: number;
  first_return_won: number;
  first_return_total: number;
  first_return_won_pct: number;
  second_return_won: number;
  second_return_total: number;
  second_return_won_pct: number;
  return_games: number;
}

/** Why a point's call rests on a doubtful AI detection (see backend judge_shot) */
export type DoubtReason =
  | 'missed_hit'
  | 'bounce_at_net'
  | 'bounce_at_glass'
  | 'bounce_at_line'
  | 'glass_at_floor'
  | 'predicted_glass'
  | 'no_position'
  | 'no_landing'
  | 'no_event';

export interface PointConfidence {
  points: number;
  uncertain: number;
  uncertain_pct: number;
  /** Uncertain points per reason */
  reasons: Partial<Record<DoubtReason, number>>;
}

// ── Summary, radar, enriched ────────────────────────────────────────────
export interface SummaryData {
  overall_score: number;
  best_stats: Array<{ label: string; value: string; qualifier: string; subtitle: string }>;
  progression: null;
  coach_advice: { strengths: string[]; improvements: string[]; program_url: string | null };
  trend_pct: number | null;
}

export interface RadarData {
  service_control: number;
  attack_power: number;
  aggressiveness: number;
  targeting: number;
  court_coverage: number;
  service_speed: number;
}

export interface EnrichedData {
  forehand_backhand: { forehand_pct: number; backhand_pct: number; hand: string };
  power_ratio: { avg_ratio: number; max_ratio: number; accelerating_pct: number };
  targeting: {
    targets: Record<string, number>;
    targeted_by: Record<string, number>;
    targets_pct?: Record<string, number>;
  };
  rally_endings: Record<string, number>;
  warmup_filter: { warmup_serves: number; match_serves: number };
  side_performance: {
    deuce_rallies: number;
    advantage_rallies: number;
    receiving_deuce?: number;
    receiving_advantage?: number;
  };
  contact_quality: { avg_distance_m: number; clean_hit_pct: number; total_analyzed: number };
  rally_length: { avg_exchanges: number; max_exchanges: number; short_pct: number; long_pct: number };
  team_repeat: { count: number; pct: number };
  speed_p98: { speed_p98_kmh: number; sprints_gt_5ms: number };
}

// ── Response ────────────────────────────────────────────────────────────
export interface MatchAnalytics {
  match_id: string;
  date: string;
  venue: string;
  court: string;
  duration_s: number;
  fps: number;
  ball_coverage_pct: number;
  /** All rallies (physical metrics) */
  rallies_count: number;
  /** Rallies counted as match points (every detected serve; point-based metrics) */
  match_rallies_count: number;
  effective_time_s: number;
  position: PerPlayer<PositionData>;
  intensity: PerPlayer<IntensityData>;
  shots: PerPlayer<ShotsData>;
  contribution: PerPlayer<ContributionData>;
  serve_returns: PerPlayer<ServeReturnsData>;
  team: Partial<Record<TeamKey, TeamData>>;
  /** Empty object when no rally could be resolved */
  match_stats: Partial<Record<TeamKey, TeamMatchStats>>;
  /** Points whose call rests on a doubtful AI detection (counted in the score) */
  point_confidence?: PointConfidence;
  /** "no_sound": the match sound was not analysed, hits chosen without it */
  hits_source?: 'ai' | 'no_sound';
  summary: PerPlayer<SummaryData>;
  enriched: PerPlayer<EnrichedData>;
  radar: PerPlayer<RadarData>;
}

export interface PlayerCard {
  player_slot: number;
  player_name: string;
  player_id: string;
  team: TeamKey;
  movement_data: { distance_km: number; max_speed_kmh: number; avg_speed_kmh: number };
  shots_data: { total_shots: number };
  position_data: { net_presence_pct: number | null; role: string };
  overall_score: number;
}

export interface AnalyticsResponse {
  analytics: MatchAnalytics;
  players: PlayerCard[];
}

/** GET /api/videos/:id */
export interface VideoMeta {
  id: string;
  title: string;
  court_name: string;
  venue: string;
  date: string;
  recorded_at: string;
  duration_seconds: number;
  duration: number;
  sport: string;
  status: string;
  match_players: Array<{ player_slot: number; player_name: string }>;
  video_url: string | null;
  thumbnail_url: string | null;
}

/** GET /api/matches */
export interface MatchEntry {
  match_id: string;
  csv_count: number;
  computed: boolean;
}

/** POST /api/match/upload */
export interface UploadResult {
  match_id: string;
  files_saved: string[];
  files_rejected: string[];
  detected: Record<string, string | null>;
  missing_required: string[];
  status: string;
  players_detected: number;
}
