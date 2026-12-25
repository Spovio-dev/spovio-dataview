import { motion } from 'framer-motion';
import { TrendingUp, TrendingDown, Trophy, Check } from 'lucide-react';
import { ReactNode } from 'react';
import { InfoPopup } from './InfoPopup';
import { SECTION_INFO } from './sectionInfo';

interface MetricCardProps {
  icon: ReactNode;
  label: string;
  value: string;
  subValue: string;
  badge?: {
    text: string;
    trend?: 'up' | 'down' | 'trophy' | 'check';
    label?: string;
  };
  color: string;
  infoKey?: keyof typeof SECTION_INFO;
}

export function MetricCard({ icon, label, value, subValue, badge, color, infoKey }: MetricCardProps) {
  const getGradientClass = (c: string) => {
    if (c === 'cyan' || c === '#0066FF' || c === 'primary') return 'from-cyan-500 to-blue-600';
    if (c === 'emerald' || c === '#00D98B' || c === '#2ED573') return 'from-emerald-500 to-teal-600';
    if (c === 'purple' || c === '#5B2C91') return 'from-violet-500 to-purple-600';
    if (c === 'rose') return 'from-rose-500 to-pink-600';
    if (c === 'amber') return 'from-amber-500 to-orange-600';
    return 'from-cyan-500 to-blue-600';
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-card text-card-foreground border border-border rounded-2xl shadow-sm overflow-hidden"
    >
      <div className={`flex items-center justify-between px-3 py-1.5 bg-gradient-to-r ${getGradientClass(color)}`}>
        <div className="flex items-center gap-1.5">
          <span className="text-white [&>svg]:w-3.5 [&>svg]:h-3.5 [&>svg]:text-white">{icon}</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>{label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {infoKey && SECTION_INFO[infoKey] && <InfoPopup {...SECTION_INFO[infoKey]} />}
        </div>
      </div>
      <div className="p-3.5">
        <div className="mb-1">
          <div className="text-3xl font-extrabold tracking-tight text-foreground">
            {value}
          </div>
          <div className="text-xs text-muted-foreground">{subValue}</div>
        </div>

        {badge && (
          <div className="flex items-center gap-1 mt-2">
            {badge.trend === 'up' && <TrendingUp className="w-3 h-3 text-emerald-500" />}
            {badge.trend === 'down' && <TrendingDown className="w-3 h-3 text-rose-500" />}
            {badge.trend === 'trophy' && <Trophy className="w-3 h-3 text-primary" />}
            {badge.trend === 'check' && <Check className="w-3 h-3 text-emerald-500" />}
            <span className={`text-xs font-medium ${
              badge.trend === 'up' ? 'text-emerald-500' :
              badge.trend === 'down' ? 'text-rose-500' :
              badge.trend === 'trophy' ? 'text-primary' :
              badge.trend === 'check' ? 'text-emerald-500' :
              'text-muted-foreground'
            }`}>
              {badge.text}
            </span>
            {badge.label && <span className="text-xs text-muted-foreground ml-1">{badge.label}</span>}
          </div>
        )}
      </div>
    </motion.div>
  );
}

