import { useMemo } from 'react';
import { motion } from 'framer-motion';
import { TrendingUp, TrendingDown, Target, Shield, Zap, AlertTriangle } from 'lucide-react';
import { ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Cell } from 'recharts';
import type { AnalyticsPlayer } from '../PlayerSelector';
import { MetricCard } from '../MetricCard';
import { InfoPopup, SECTION_INFO } from '../InfoPopup';

interface ContributionTabProps {
  player: AnalyticsPlayer;
  analyticsData?: any;
}

export function ContributionTab({ player, analyticsData }: ContributionTabProps) {
  const playerId = player.playerId || `J${player.id}`;
  const data = analyticsData?.contribution?.[playerId];

  const { positive, negative, howWin, howLose, ralliesPlayed } = useMemo(() => {
    if (data) {
      const win = data.how_you_win || {};
      const lose = data.how_you_lose || {};
      return {
        positive: data.positive_pct ?? 0,
        negative: data.negative_pct ?? 0,
        howWin: {
          winners: win.winners_pct ?? 0,
          opponentErrors: win.opponent_errors_pct ?? 0,
        },
        howLose: {
          netErrors: lose.net_errors_pct ?? 0,
          wallErrors: lose.wall_errors_pct ?? 0,
          opponentWinners: lose.opponent_winners_pct ?? 0,
        },
        ralliesPlayed: data.points_played ?? 0,
      };
    }
    return {
      positive: 58,
      negative: 42,
      howWin: { winners: 25, opponentErrors: 33 },
      howLose: { netErrors: 15, wallErrors: 12, opponentWinners: 15 },
      ralliesPlayed: 46,
    };
  }, [data]);

  const contributionData = [
    { name: 'Positive', value: positive, color: '#10B981' },
    { name: 'Négative', value: negative, color: '#EF4444' },
  ];

  const howWinData = [
    { name: 'Winners', value: howWin.winners, color: '#10B981' },
    { name: 'Err. Adversaire', value: howWin.opponentErrors, color: '#06B6D4' },
  ];

  const howLoseData = [
    { name: 'Err. Filet', value: howLose.netErrors, color: '#EF4444' },
    { name: 'Err. Mur (Out)', value: howLose.wallErrors, color: '#F97316' },
    { name: 'Winners Adv.', value: howLose.opponentWinners, color: '#8B5CF6' },
  ];

  return (
    <div className="space-y-6">
      {/* Main Contribution */}
      <div className="grid grid-cols-2 gap-4">
        <MetricCard
          icon={<TrendingUp className="w-4 h-4 text-emerald-500" />}
          label="Contribution Positive"
          value={`${positive}%`}
          subValue="Points gagnés grâce au joueur"
          badge={{ text: `${ralliesPlayed} rallies`, trend: 'check' }}
          color="emerald"
          infoKey="contribution_positive"
        />
        <MetricCard
          icon={<TrendingDown className="w-4 h-4 text-rose-500" />}
          label="Contribution Négative"
          value={`${negative}%`}
          subValue="Points perdus par le joueur"
          color="purple"
          infoKey="contribution_negative"
        />
      </div>


      {/* How You Win */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-600">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Comment Vous Gagnez Les Points</span>
          </div>
          <InfoPopup {...SECTION_INFO.comment_gagner} />
        </div>
        <div className="p-6">
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={howWinData} layout="vertical" barSize={24}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} unit="%" />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                formatter={(val: number) => [`${val}%`, '']}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                {howWinData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        </div>
      </motion.div>

      {/* How You Lose */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-white" />
            <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Comment Vous Perdez Les Points</span>
          </div>
          <InfoPopup {...SECTION_INFO.comment_perdre} />
        </div>
        <div className="p-6">
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={howLoseData} layout="vertical" barSize={24}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.3} />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} unit="%" />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
              <Tooltip
                contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '12px', fontSize: '12px' }}
                formatter={(val: number) => [`${val}%`, '']}
              />
              <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                {howLoseData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        </div>
      </motion.div>

      {/* Net Approach (cross-CSV) */}
      {data?.net_approach && data.net_approach.total > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="bg-card text-card-foreground border border-border rounded-2xl shadow-lg overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-primary to-indigo-600">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-white" />
              <span className="text-xs font-bold uppercase tracking-wider text-white" style={{ fontFamily: 'Montserrat, sans-serif' }}>Montées Au Filet</span>
            </div>
            <InfoPopup {...SECTION_INFO.montees_filet} />
          </div>
          <div className="p-6">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-primary/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-primary">{data.net_approach.total}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Montées</p>
            </div>
            <div className="bg-emerald-500/10 rounded-xl p-4 text-center">
              <p className="text-2xl font-extrabold text-emerald-500">{data.net_approach.wins}</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Gagnées</p>
            </div>
            <div className={`rounded-xl p-4 text-center ${data.net_approach.win_pct >= 50 ? 'bg-emerald-500/10' : 'bg-amber-500/10'}`}>
              <p className={`text-2xl font-extrabold ${data.net_approach.win_pct >= 50 ? 'text-emerald-500' : 'text-amber-500'}`}>{data.net_approach.win_pct}%</p>
              <p className="text-[10px] text-muted-foreground font-semibold uppercase mt-1">Taux</p>
            </div>
          </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
