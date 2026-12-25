import { motion } from 'framer-motion';
import { Gauge } from 'lucide-react';
import { InfoPopup } from './InfoPopup';
import { SECTION_INFO } from './sectionInfo';
import { MISSING, isMeasured } from '@/lib/displayMode';

interface CircularGaugeProps {
  /** null: not measured ("—") */
  value: number | null;
  label: string;
  distribution?: { faible: number; moyen: number; eleve: number };
}

export function CircularGauge({ value, label, distribution }: CircularGaugeProps) {
  const getColor = (val: number) => {
    if (val >= 71) return '#0066FF';
    if (val >= 41) return '#00D98B';
    return '#00F2FE';
  };

  const color = getColor(value ?? 0);
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, value || 0));
  const offset = circumference - (clamped / 100) * circumference;
  const levels = [
    { key: 'faible', label: 'Faible', color: '#00F2FE', pct: distribution?.faible ?? 0 },
    { key: 'moyen', label: 'Moyen', color: '#00D98B', pct: distribution?.moyen ?? 0 },
    { key: 'eleve', label: 'Élevé', color: '#0066FF', pct: distribution?.eleve ?? 0 },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.5 }}
      className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
        <div className="flex items-center gap-2">
          <Gauge className="w-4 h-4 text-white" />
          <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <InfoPopup {...SECTION_INFO.intensite} />
        </div>
      </div>
      <div className="p-4 flex items-center gap-4">
        {/* Compact gauge */}
        <div className="relative w-24 h-24 shrink-0">
          <svg className="transform -rotate-90 w-24 h-24" viewBox="0 0 88 88">
            <circle cx="44" cy="44" r={radius} fill="none" stroke="currentColor" strokeWidth="8" className="text-muted/30" />
            <motion.circle
              cx="44"
              cy="44"
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: offset }}
              transition={{ duration: 1.5, ease: 'easeOut' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold leading-none" style={{ fontFamily: 'Bebas Neue, sans-serif', color }}>
              {isMeasured(value) ? value : MISSING}
            </span>
            {isMeasured(value) && <span className="text-[10px] text-muted-foreground">/ 100</span>}
          </div>
        </div>

        {/* Time spent at each effort level */}
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-muted/40">
            {levels.map((l) => (
              <div key={l.key} style={{ width: `${l.pct}%`, backgroundColor: l.color }} />
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            {levels.map((l) => (
              <div key={l.key} className="flex flex-col">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: l.color }} />
                  {l.label}
                </span>
                <span className="font-bold text-sm">{distribution ? `${l.pct}%` : '-'}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

