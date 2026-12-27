import { HelpCircle } from 'lucide-react';
import type { DoubtReason, PointConfidence } from '@/types/analytics';
import { SHOW_UNCERTAIN } from '@/lib/displayMode';

const DOUBT_LABELS: Record<DoubtReason, string> = {
  missed_hit: 'frappe adverse non détectée',
  bounce_at_net: 'rebond collé au filet',
  bounce_at_glass: 'rebond collé à la vitre',
  bounce_at_line: 'rebond juste derrière une ligne',
  glass_at_floor: 'impact vitre au ras du sol',
  predicted_glass: 'vitre prédite, balle non vue',
  no_position: 'rebond sans position',
  no_landing: 'aucun rebond après le filet',
  no_event: 'rien de détecté après la frappe',
};

interface UncertainPointsNoteProps {
  confidence?: PointConfidence;
  /** What these points are left out of, e.g. "vos winners et vos fautes" */
  excludedFrom: string;
}

/** Points whose call rests on a doubtful AI detection: counted, credited to nobody. */
export function UncertainPointsNote({ confidence, excludedFrom }: UncertainPointsNoteProps) {
  if (!SHOW_UNCERTAIN || !confidence || confidence.uncertain <= 0) return null;
  const reasons = (Object.entries(confidence.reasons) as [DoubtReason, number][])
    .sort((a, b) => b[1] - a[1])
    .map(([reason, n]) => `${DOUBT_LABELS[reason] ?? reason} (${n})`)
    .join(', ');
  const plural = confidence.uncertain > 1;

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
      <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <p>
        <span className="font-semibold text-foreground">
          {confidence.uncertain} point{plural ? 's' : ''} incertain{plural ? 's' : ''} sur {confidence.points}
        </span>{' '}
        : la détection de l'IA y est douteuse ({reasons}). {plural ? 'Ils comptent' : 'Il compte'} dans le
        score, mais pas dans {excludedFrom}.
      </p>
    </div>
  );
}
