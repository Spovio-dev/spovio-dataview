import { MapPin, Zap, Target, Users, BarChart3, TrendingUp, Crosshair } from 'lucide-react';
import { motion } from 'framer-motion';
import { IS_PRODUCTION } from '@/lib/displayMode';

export type TabType = 'position' | 'intensity' | 'shots' | 'contribution' | 'serve_returns' | 'team' | 'summary';

interface MetricsTabsProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  embeddedInHeader?: boolean;
}

const ALL_TABS = [
  { id: 'position' as TabType, label: 'Position', shortLabel: 'Pos.', icon: MapPin },
  { id: 'intensity' as TabType, label: 'Intensité', shortLabel: 'Intens.', icon: Zap },
  { id: 'shots' as TabType, label: 'Frappes', shortLabel: 'Frappes', icon: Target },
  { id: 'contribution' as TabType, label: 'Contribution', shortLabel: 'Contrib.', icon: TrendingUp },
  { id: 'serve_returns' as TabType, label: 'Service', shortLabel: 'Service', icon: Crosshair },
  { id: 'team' as TabType, label: 'Équipe', shortLabel: 'Équipe', icon: Users },
  { id: 'summary' as TabType, label: 'Résumé', shortLabel: 'Résumé', icon: BarChart3 },
];

// Contribution rests on the point outcomes (who won each point): hidden in production
export const VISIBLE_TABS = IS_PRODUCTION ? ALL_TABS.filter((t) => t.id !== 'contribution') : ALL_TABS;
const tabs = VISIBLE_TABS;

export function MetricsTabs({ activeTab, onTabChange, embeddedInHeader = false }: MetricsTabsProps) {
  const content = (
    <>
      {/* Mobile Integrated Tab Strip (< sm) */}
      <div className="sm:hidden w-full border-t border-border/40 pt-1.5 pb-0.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex gap-1 min-w-max px-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`relative flex flex-col items-center justify-center py-2 px-3 min-w-[56px] transition-all cursor-pointer rounded-lg ${
                  isActive ? 'text-primary font-bold bg-primary/5' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className={`w-4.5 h-4.5 transition-transform duration-200 ${isActive ? 'scale-110 text-primary' : 'text-muted-foreground/80'}`} />
                <span className="text-[11px] tracking-tight leading-none mt-1 font-semibold text-center whitespace-nowrap">
                  {tab.shortLabel}
                </span>

                {isActive && (
                  <motion.div
                    layoutId="mobileActiveTabUnderline"
                    className="absolute -bottom-0.5 left-2 right-2 h-0.5 bg-primary rounded-full shadow-[0_0_8px_hsl(var(--primary)/0.6)]"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>


      {/* Desktop Tabs (>= sm) */}
      <div className="hidden sm:block border-b border-border/60 pt-1">
        <div className="flex items-center gap-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;

            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`relative flex items-center gap-2 px-3.5 py-2 rounded-t-xl text-xs sm:text-sm transition-colors cursor-pointer ${
                  isActive
                    ? 'text-primary font-bold bg-primary/5'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
                }`}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>{tab.label}</span>

                {isActive && (
                  <motion.div
                    layoutId="desktopActiveTabUnderline"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary"
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  if (embeddedInHeader) {
    return <div className="w-full">{content}</div>;
  }

  return (
    <div className="py-2 mb-4 sticky top-[72px] sm:top-[76px] z-30 bg-background/95 backdrop-blur-md -mx-4 px-4 sm:mx-0 sm:px-0 sm:bg-transparent sm:backdrop-blur-none">
      {content}
    </div>
  );
}


