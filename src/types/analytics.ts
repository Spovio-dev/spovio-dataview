export interface TimelinePoint {
  time: string;
  zone: number;
}

export interface CoverageData {
  horizontal_pct: number;
  vertical_pct: number;
}

export interface ZoneData {
  attack_pct: number;
  defense_pct: number;
  transition_pct: number;
}

export interface ShotStatus {
  rebond_sol: number;
  retour_direct: number;
  balle_au_filet: number;
  directe_vitre: number;
}

export interface PositionData {
  distance_km: number;
  speed_max_kmh: number;
  speed_avg_kmh: number;
  surface_pct: number;
  dist_to_net_m: number;
  timeline: TimelinePoint[];
  total_shots: number;
  shot_status: ShotStatus;
  valid_pct: number;
  performance_score: number;
  highlight: string;
  coverage: CoverageData;
  zones: ZoneData;
  heatmap_cells?: HeatmapCell[];
}

export interface HeatmapCell {
  cx: number;
  cy: number;
  count: number;
}

export interface SprintDistribution {
  short_0_1s: number;
  long_1_3s: number;
}

export interface IntensityData {
  score: number;
  distribution: Record<string, number>;
  sprints: {
    count: number;
    distance_m: number;
    max_speed_kmh: number;
  };
  sprint_distribution: SprintDistribution;
  player_load: number;
  calories_kcal: number;
  effective_time_min: number;
  total_time_min: number;
  recovery_hours: number;
  acceleration_timeline: Array<{ time: string; accel: number }>;
  peak_accel: number;
  peak_decel: number;
}

export interface TrajectoryData {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  speed_kmh: number;
  t_s: number;
  is_fault: boolean;
  fault_type: string;
  stroke: string;
}

export interface ShotsData {
  total_shots: number;
  valid_pct: number;
  avg_speed_kmh: number;
  max_speed_kmh: number;
  shot_status: ShotStatus;
  trajectories: TrajectoryData[];
  zones: ZoneData;
}

export interface HowYouLose {
  net_errors_pct: number;
  wall_errors_pct: number;
  opponent_winners_pct: number;
}

export interface HowYouWin {
  winners_pct: number;
  opponent_errors_pct: number;
}

export interface ContributionData {
  positive_pct: number;
  negative_pct: number;
  how_you_lose: HowYouLose;
  how_you_win: HowYouWin;
  points_played: number;
}

export interface ServeData {
  total: number;
  first_in_pct: number;
  avg_speed_kmh: number;
  max_speed_kmh: number;
  aces: number;
  double_faults: number;
  points_won_pct: number;
  plus1_success_pct: number;
}

export interface ReturnData {
  total: number;
  errors_pct: number;
  types: {
    flat_pct: number;
    short_lob_pct: number;
    long_lob_pct: number;
  };
}

export interface ServeReturnsData {
  serve: ServeData;
  returns: ReturnData;
}

export interface TeamCoordination {
  avg_dist_m: number;
  x_spread_m: number;
  y_spread_m: number;
  both_net_pct: number;
  both_back_pct: number;
}

export interface RadarData {
  shot_quality: number;
  consistency: number;
  speed_power: number;
  targeting: number;
  court_coverage: number;
  service_speed: number;
}

export interface SummaryData {
  performance_score: number;
  total_shots: number;
  valid_pct: number;
  avg_speed_kmh: number;
  max_speed_kmh: number;
  distance_km: number;
  surface_pct: number;
  coach_tips: {
    strengths: string[];
    improvements: string[];
  };
}

export interface PlayerCard {
  id: string;
  name: string;
  team: string;
}

export interface AnalyticsResponse {
  analytics: {
    match_id: string;
    date: string;
    venue: string;
    court: string;
    duration_s: number;
    fps: number;
    ball_coverage_pct: number;
    rallies_count: number;
    effective_time_s: number;
    position: Record<string, PositionData>;
    intensity: Record<string, IntensityData>;
    shots: Record<string, ShotsData>;
    contribution: Record<string, ContributionData>;
    serve_returns: Record<string, ServeReturnsData>;
    team: Record<string, unknown>;
    match_stats: Record<string, unknown>;
    summary: Record<string, SummaryData>;
    enriched: Record<string, unknown>;
    radar: Record<string, RadarData>;
  };
  players: PlayerCard[];
}
