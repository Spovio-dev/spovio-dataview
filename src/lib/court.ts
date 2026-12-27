/**
 * Court drawings (Heatmap, Trajectoires): where a court x (0–10 m) goes
 * across the drawing.
 *
 * The court frame of the AI is such that a player in the low half (y < 10)
 * facing the net has his right on the small x side (checked on the videos,
 * and on the 1st serve of each game, always served from the right).  The
 * drawings show the player's half at the bottom, seen from behind him, so x
 * runs from right to left: the right-side player is drawn on the right.
 */
export const COURT_WIDTH_M = 10;

/** Share of the drawing width (0 = left edge, 1 = right edge) for a court x. */
export function courtXShare(x: number): number {
  return (COURT_WIDTH_M - x) / COURT_WIDTH_M;
}
