import { motion } from 'framer-motion';
import { UserCheck } from 'lucide-react';

export interface AnalyticsPlayer {
  id: number;
  name: string;
  team: 'A' | 'B';
  position: string;
  /** null: not measured (shown as "—") */
  distance: number | null;
  maxSpeed: number | null;
  shots: number | null;
  performanceScore: number | null;
  isUser?: boolean;
  playerId?: string;
}

interface PlayerSelectorProps {
  players: AnalyticsPlayer[];
  selectedPlayer: AnalyticsPlayer;
  onSelectPlayer: (player: AnalyticsPlayer) => void;
}

export function PlayerSelector({ players, selectedPlayer, onSelectPlayer }: PlayerSelectorProps) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-1 -mx-4 px-4 sm:mx-0 sm:px-0">
      {players.map((player, index) => {
        const isUser = player.id === 1 || player.isUser || index === 0;
        const isSelected = selectedPlayer.id === player.id;
        const isTeamA = player.team === 'A';

        const gradientClass = isUser
          ? 'from-primary to-indigo-600'
          : isTeamA ? 'from-cyan-500 to-blue-600' : 'from-emerald-500 to-teal-600';

        return (
          <motion.button
            key={player.id}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.03 }}
            onClick={() => onSelectPlayer(player)}
            className={`relative flex items-center gap-1.5 shrink-0 rounded-full transition-all cursor-pointer ${
              isSelected
                ? `bg-gradient-to-r ${gradientClass} text-white shadow-md pl-1.5 pr-3 py-1`
                : 'bg-card border border-border/80 hover:border-primary/40 text-foreground pl-1.5 pr-3 py-1'
            }`}
          >
            <div className={`flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full text-[9px] sm:text-[10px] font-extrabold shrink-0 ${
              isSelected ? 'bg-white/20 text-white' : `bg-gradient-to-br ${gradientClass} text-white`
            }`}>
              {isUser ? <UserCheck className="w-3 h-3" /> : `J${player.id}`}
            </div>
            <div className="flex flex-col items-start min-w-0">
              <span className={`text-[10px] sm:text-xs font-bold leading-tight truncate max-w-[80px] sm:max-w-[100px] ${
                isSelected ? 'text-white' : 'text-foreground'
              }`} style={{ fontFamily: 'Montserrat, sans-serif' }}>
                {player.name}
              </span>
              <span className={`text-[8px] sm:text-[9px] leading-tight ${
                isSelected ? 'text-white/70' : 'text-muted-foreground'
              }`}>
                {isUser ? 'VOUS' : isTeamA ? 'Éq. A' : 'Éq. B'}
              </span>
            </div>
          </motion.button>
        );
      })}
    </div>
  );
}
